import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { CloudProvider } from '@beverts312/backstage-plugin-cloud-resources-import';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import { z } from 'zod';
import type { RepoAction } from '../actions/registry';
import { writeFilesAction } from '../actions/writeFiles';
import { createActivities } from '../activities';
import { FakeGithub, createFakeGithub, testEntity } from '../testUtils';
import type { EntityRepoWorkflowInput } from './entityRepo';

jest.setTimeout(60_000);

const provider: CloudProvider = {
  vendor: 'cloudflare',
  mappings: [{ vendor: 'cloudflare', type: 'bucket', managedFields: [] }],
  async scopes() {
    return [{ id: 'one' }];
  },
  async *discover(source) {
    if (source.accounts) throw new Error('expired token');
    yield {
      vendor: 'cloudflare',
      type: 'bucket',
      externalId: 'b1',
      name: 'orders',
      accountAlias: 'prod',
      spec: {},
    };
  },
};

/** Bundle in a new process: Temporal's bundler can't run inside Jest. */
async function bundleWorkflows() {
  const out = join(tmpdir(), `workflow-bundle-${process.pid}.js`);
  const script = `
    const { bundleWorkflowCode } = require('@temporalio/worker');
    const [workflowsPath, out] = process.argv.slice(1);
    bundleWorkflowCode({ workflowsPath }).then(({ code }) =>
      require('node:fs').writeFileSync(out, code));`;
  await promisify(execFile)(
    process.execPath,
    ['-e', script, require.resolve('./index.ts'), out],
    { cwd: __dirname },
  );
  const code = await readFile(out, 'utf8');
  await rm(out);
  return { code };
}

describe('workflows', () => {
  let env: TestWorkflowEnvironment;
  let workflowBundle: { code: string };
  let github: FakeGithub;
  let importsDir: string;
  let runs = 0;

  beforeAll(async () => {
    [env, workflowBundle] = await Promise.all([
      TestWorkflowEnvironment.createTimeSkipping(),
      bundleWorkflows(),
    ]);
  });
  afterAll(() => env?.teardown());

  beforeEach(async () => {
    runs += 1;
    github = await createFakeGithub();
    importsDir = join(github.root, 'imports');
    await mkdir(importsDir);
  });
  afterEach(() => github.cleanup());

  /** Run `fn` with a worker like the real one, on queues of its own. */
  async function withWorker<T>(
    fn: (start: (type: string, input: unknown) => Promise<any>) => Promise<T>,
    options: {
      actions?: Record<string, RepoAction>;
      queues?: string[];
      workflowBundle?: { code: string };
      request?: (route: string, params?: any) => Promise<{ data: any }>;
    } = {},
  ): Promise<T> {
    const taskQueue = `shared-${runs}`;
    const own = `own-${runs}`;
    const queues = options.queues ?? [own];
    const activities = {
      ...createActivities({
        workDir: github.workDir,
        githubToken: 'secret',
        remoteUrl: github.remoteUrl,
        github: { request: options.request ?? github.client.request },
        gitAuthor: { name: 'Bot', email: 'bot@example.com' },
        importsDir,
        providers: [provider],
        ownTaskQueue: own,
        actions: { 'write-files': writeFilesAction, ...options.actions },
      }),
      getWorkerTaskQueue: async () =>
        queues.length > 1 ? queues.shift()! : queues[0],
    };
    const common = {
      connection: env.nativeConnection,
      activities,
      maxHeartbeatThrottleInterval: 1_000,
    };
    const [shared, local] = await Promise.all([
      Worker.create({
        ...common,
        taskQueue,
        workflowBundle: options.workflowBundle ?? workflowBundle,
      }),
      Worker.create({ ...common, taskQueue: own }),
    ]);
    return shared.runUntil(
      local.runUntil(
        fn((type, input) =>
          env.client.workflow.start(type, {
            taskQueue,
            workflowId: `run-${runs}`,
            args: [input],
          }),
        ),
      ),
    );
  }

  const input = (
    overrides: Partial<EntityRepoWorkflowInput> = {},
  ): EntityRepoWorkflowInput => ({
    entity: testEntity,
    action: 'write-files',
    params: { files: [{ path: 'new.md', content: 'new' }] },
    ...overrides,
  });

  const run = (i: EntityRepoWorkflowInput, options = {}) =>
    withWorker(
      async start => (await start('entityRepoWorkflow', i)).result(),
      options,
    );

  const expectClean = () =>
    expect(readdir(github.workDir)).resolves.toEqual([]);

  it('opens a pull request by default', async () => {
    await expect(run(input())).resolves.toMatchObject({
      entityRef: 'resource:default/github-shop',
      repo: { owner: 'acme', name: 'shop', baseBranch: 'main' },
      publish: { status: 'pull-request', url: 'https://pr/1' },
    });
    expect(github.pulls).toHaveLength(1);
    await expectClean();
  });

  it('pushes to the base branch', async () => {
    await expect(
      run(input({ publish: { mode: 'push' } })),
    ).resolves.toMatchObject({ publish: { status: 'pushed' } });
    await expect(github.git('show', 'main:new.md')).resolves.toBe('new');
    expect(github.pulls).toEqual([]);
    await expectClean();
  });

  it('publishes nothing in a dry run, or without changes', async () => {
    await expect(
      run(input({ publish: { mode: 'none' } })),
    ).resolves.toMatchObject({ publish: { status: 'dry-run' } });
    runs += 1;
    await expect(
      run(input({ params: { files: [{ path: 'none', delete: true }] } })),
    ).resolves.toMatchObject({ publish: { status: 'nothing-to-do' } });
    await expect(github.git('branch', '--list')).resolves.toBe('* main');
    await expectClean();
  });

  it('retries a failing action from a clean checkout, then cleans up', async () => {
    const seen: string[][] = [];
    const broken: RepoAction = {
      params: z.unknown(),
      async run({ dir }) {
        seen.push((await readdir(dir)).sort());
        await writeFile(join(dir, 'half-done'), 'x');
        throw new Error('broken');
      },
    };
    await expect(
      run(input({ action: 'broken' }), { actions: { broken } }),
    ).rejects.toThrow();
    expect(seen).toEqual(Array(3).fill(['.git', 'README.md']));
    expect(github.pulls).toEqual([]);
    await expectClean();
  });

  it('cleans up when it is cancelled', async () => {
    let started: () => void;
    const running = new Promise<void>(resolve => {
      started = resolve;
    });
    let stopped = false;
    const slow: RepoAction = {
      params: z.unknown(),
      run: ({ signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => {
            stopped = true;
            reject(signal.reason);
          });
          started();
        }),
    };
    await withWorker(
      async start => {
        const handle = await start(
          'entityRepoWorkflow',
          input({ action: 'slow' }),
        );
        await running;
        await handle.cancel();
        await expect(handle.result()).rejects.toMatchObject({
          cause: { name: 'CancelledFailure' },
        });
      },
      { actions: { slow } },
    );
    expect(stopped).toBe(true);
    await expectClean();
  });

  it('starts again on another worker when the first one is gone', async () => {
    // The test server waits for this timeout in real time, so shorten it.
    const code = workflowBundle.code.replace(
      /scheduleToStartTimeout: '2 minutes'/,
      "scheduleToStartTimeout: '2 seconds'",
    );
    expect(code).not.toBe(workflowBundle.code);
    await expect(
      run(input(), {
        queues: [`gone-${runs}`, `own-${runs}`],
        workflowBundle: { code },
      }),
    ).resolves.toMatchObject({ publish: { status: 'pull-request' } });
    await expectClean();
  });

  it('starts again when the checkout is gone or the base branch moved', async () => {
    let attempts = 0;
    const flaky: RepoAction = {
      params: z.unknown(),
      async run({ dir }) {
        attempts += 1;
        if (attempts === 1) {
          await rm(dir, { recursive: true });
          return 'lost';
        }
        if (attempts === 2) await github.commit('other', 'x');
        await writeFile(join(dir, 'new'), 'new');
        return 'ok';
      },
    };
    await expect(
      run(input({ action: 'flaky', publish: { mode: 'push' } }), {
        actions: { flaky },
      }),
    ).resolves.toMatchObject({ publish: { status: 'pushed' } });
    expect(attempts).toBe(3);
    await expect(github.git('show', 'main:other')).resolves.toBe('x');
    await expect(github.git('show', 'main:new')).resolves.toBe('new');
    await expectClean();
  });

  it.each([
    ['an unknown action', { action: 'toString' }],
    ['invalid params', { params: { files: [] } }],
    ['an entity ref without a catalog', { entity: 'component:default/x' }],
  ])('fails before cloning for %s', async (_, overrides) => {
    await expect(run(input(overrides))).rejects.toThrow();
    await expect(readdir(github.workDir)).rejects.toThrow(/ENOENT/);
  });

  it('refuses archived repos', async () => {
    github.repoInfo.archived = true;
    await expect(run(input())).rejects.toMatchObject({
      cause: { cause: { message: 'acme/shop is archived' } },
    });
  });

  it.each([
    [{ name: 'Backstage' }, 'Hello, Backstage!'],
    [{}, 'Hello, world!'],
    [undefined, 'Hello, world!'],
  ])('says hello for %j', async (i, expected) => {
    await expect(
      withWorker(async start =>
        (await start('helloWorldWorkflow', i)).result(),
      ),
    ).resolves.toBe(expected);
  });

  describe('cloudResourcesImportWorkflow', () => {
    const importRun = (i: object, request?: any) =>
      withWorker(
        async start =>
          (await start('cloudResourcesImportWorkflow', i)).result(),
        { request },
      );

    const treeFor = (path: string) =>
      path.includes('/git/trees') ? [] : { sha: 'tree' };

    /** GitHub's Git Data API, for an empty repo without an import PR. */
    const request = () =>
      jest.fn(async (route: string, params: any = {}) => {
        const [method, path] = route.split(' ');
        if (route === 'GET /repos/{owner}/{repo}/pulls') return { data: [] };
        if (params.ref === 'heads/cloud-import/test') {
          throw Object.assign(new Error('Not Found'), { status: 404 });
        }
        if (method === 'POST' && path.endsWith('/pulls')) {
          return { data: { number: 7, html_url: 'https://pr/7' } };
        }
        return {
          data: { object: { sha: 'base' }, sha: 'new', tree: treeFor(path) },
        };
      });

    beforeEach(() =>
      writeFile(
        join(importsDir, 'test.yaml'),
        `name: test
repo: { owner: acme, name: catalog, path: '' }
defaults: { owner: 'user:me' }
sources: [{ vendor: cloudflare }]
`,
      ),
    );

    const summary = [
      { vendor: 'cloudflare', type: 'bucket', create: 1, update: 0, delete: 0 },
    ];

    it('opens a pull request with new files where the catalog reads them', async () => {
      const api = request();
      await expect(importRun({ config: 'test' }, api)).resolves.toMatchObject({
        summary,
        publish: { status: 'created', url: 'https://pr/7' },
      });
      const tree = api.mock.calls.find(
        ([r]) => r.startsWith('POST') && r.endsWith('/git/trees'),
      );
      expect(tree![1].tree[0].path).toBe(
        'cloudflare/prod/bucket/prod-orders.yaml',
      );
    });

    it('writes nothing in a dry run', async () => {
      const api = request();
      await expect(
        importRun({ config: 'test', dryRun: true }, api),
      ).resolves.toMatchObject({ summary, publish: { status: 'dry-run' } });
      expect(api.mock.calls.every(([r]) => r.startsWith('GET '))).toBe(true);
    });

    it('leaves the open pull request alone when every scan fails', async () => {
      await writeFile(
        join(importsDir, 'broken.yaml'),
        `name: test
repo: { owner: acme, name: catalog }
defaults: { owner: 'user:me' }
sources: [{ vendor: cloudflare, accounts: [x] }]
`,
      );
      const api = request();
      await expect(importRun({ config: 'broken' }, api)).rejects.toMatchObject({
        cause: { cause: { message: expect.stringContaining('expired token') } },
      });
      expect(api).not.toHaveBeenCalled();
    });

    it.each(['missing', '../test'])(
      'does not retry config %s',
      async config => {
        await expect(importRun({ config })).rejects.toMatchObject({
          cause: { cause: { type: 'ImportConfigError' } },
        });
      },
    );
  });
});
