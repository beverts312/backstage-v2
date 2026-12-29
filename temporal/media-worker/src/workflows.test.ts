import { execFile } from 'node:child_process';
import { writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { ConfigReader } from '@backstage/config';
import { MediaDeriver } from '@beverts312/backstage-plugin-media-node';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import { createActivities } from './activities';
import { createStores, makeMedia, probe } from './testUtils';

jest.setTimeout(60_000);

/** Bundle in a new process: Temporal's bundler can't run inside Jest. */
async function bundleWorkflows() {
  const out = join(tmpdir(), `media-workflow-bundle-${process.pid}.js`);
  const script = `
    const { bundleWorkflowCode } = require('@temporalio/worker');
    const [workflowsPath, out] = process.argv.slice(1);
    bundleWorkflowCode({ workflowsPath }).then(({ code }) =>
      require('node:fs').writeFileSync(out, code));`;
  await promisify(execFile)(
    process.execPath,
    ['-e', script, require.resolve('./workflows.ts'), out],
    { cwd: __dirname },
  );
  const code = await readFile(out, 'utf8');
  await rm(out);
  return { code };
}

/** The deriver of the backend and this worker, with a real Temporal server. */
describe('deriving with Temporal', () => {
  let temporal: TestWorkflowEnvironment;
  let workflowBundle: { code: string };
  let env: Awaited<ReturnType<typeof createStores>>;
  let runs = 0;

  beforeAll(async () => {
    // Where downloads are blocked, this can be a `temporal` that is there already.
    const path = process.env.TEMPORAL_CLI_PATH;
    [temporal, workflowBundle] = await Promise.all([
      TestWorkflowEnvironment.createLocal(
        path ? { server: { executable: { type: 'existing-path', path } } } : {},
      ),
      bundleWorkflows(),
    ]);
  });
  afterAll(() => temporal?.teardown());
  beforeEach(async () => {
    env = await createStores();
    runs += 1;
  });
  afterEach(() => env.cleanup());

  function setup() {
    const taskQueue = `media-${runs}`;
    const deriver = new MediaDeriver({
      config: new ConfigReader({
        temporal: { connections: [{ name: 'local', address: 'x:1' }] },
        media: {
          derive: { taskQueue },
          ingest: [
            {
              id: 'nas',
              store: 'nas',
              layout: 'flat',
              derive: { thumbnail: true, proxy: true },
            },
          ],
        },
      }),
      temporal: { getClient: async () => temporal.client } as any,
      stores: env.stores,
    });
    const activities = createActivities({
      stores: env.stores,
      workDir: env.workDir,
      timeoutMs: 50_000,
      maxOutputBytes: 1e9,
    });
    const plan = async (path: string) =>
      (await deriver.plan('nas', {
        type: 'video',
        files: [
          { role: 'original', store: 'nas', path, mimeType: 'video/mp4' },
        ],
      }))!;
    const etag = async (path: string) =>
      (await (await env.stores.store('nas')).head(path))!.etag;
    const withWorker = async <T>(fn: () => Promise<T>) =>
      (
        await Worker.create({
          connection: temporal.nativeConnection,
          taskQueue,
          activities,
          workflowBundle,
        })
      ).runUntil(fn);
    const finished = async (path: string) => {
      const version = await etag(path);
      for (;;) {
        const status = await deriver.getStatus(await plan(path), version);
        if (status.state !== 'running') return status;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    };
    return { deriver, activities, plan, etag, withWorker, finished };
  }

  it('makes the files, once at a time', async () => {
    const { deriver, plan, etag, withWorker, finished } = setup();
    // Each test has its own file, as they share a server.
    const path = `film-${runs}.mp4`;
    await makeMedia(
      join(env.root, path),
      '-f lavfi -i testsrc2=s=320x180:d=2:r=10 -c:v libx264 -preset ultrafast',
    );
    const version = await etag(path);
    expect(await deriver.getStatus(await plan(path), version)).toEqual({
      state: 'none',
      isCurrent: false,
    });
    // Two backends at the same moment.
    const started = await Promise.all([
      deriver.start(await plan(path), version),
      deriver.start(await plan(path), version),
    ]);
    expect(started.sort()).toEqual([false, true]);
    expect(await deriver.getStatus(await plan(path), version)).toEqual({
      state: 'running',
      isCurrent: true,
    });

    const status = await withWorker(() => finished(path));
    expect(status).toEqual({
      state: 'done',
      isCurrent: true,
      result: { duration: 2, width: 320, height: 180, codec: 'h264' },
    });
    const proxy = await probe(join(env.root, `film-${runs}.proxy.mp4`));
    expect(proxy.streams[0].codec_name).toBe('h264');
    await probe(join(env.root, `film-${runs}.thumb.jpg`));
    // For another version, it would have to run again.
    expect(await deriver.getStatus(await plan(path), 'new')).toMatchObject({
      isCurrent: false,
    });

    const ids: string[] = [];
    for await (const { workflowId } of temporal.client.workflow.list()) {
      ids.push(workflowId);
    }
    expect(ids).toEqual([expect.stringMatching(/^derive-media-[0-9a-f]{32}$/)]);
  });

  it('gives a reason for a corrupt file, and tries it once', async () => {
    const { deriver, activities, plan, etag, withWorker, finished } = setup();
    const path = `corrupt-${runs}.mp4`;
    await writeFile(join(env.root, path), 'not a video');
    const probeMedia = jest.spyOn(activities, 'probeMedia');
    await deriver.start(await plan(path), await etag(path));
    const status = await withWorker(() => finished(path));
    expect(status).toEqual({
      state: 'failed',
      isCurrent: true,
      reason: expect.stringMatching(/^The file can't be read: /),
    });
    expect(probeMedia).toHaveBeenCalledTimes(1);
  });

  it('still makes the proxy if the thumbnail fails', async () => {
    const { deriver, activities, plan, etag, withWorker, finished } = setup();
    const path = `half-${runs}.mp4`;
    await makeMedia(
      join(env.root, path),
      '-f lavfi -i testsrc2=s=320x180:d=1:r=10 -c:v libx264 -preset ultrafast',
    );
    const { ApplicationFailure } = jest.requireActual('@temporalio/common');
    activities.makeThumbnail = async () => {
      throw ApplicationFailure.nonRetryable('No picture', 'MediaProblem');
    };
    await deriver.start(await plan(path), await etag(path));
    expect(await withWorker(() => finished(path))).toMatchObject({
      state: 'failed',
      reason: 'No picture',
    });
    await probe(join(env.root, `half-${runs}.proxy.mp4`));
  });
});
