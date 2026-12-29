import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { EntityProviderMutation } from '@backstage/plugin-catalog-node';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import {
  MediaDeriver,
  createMediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { parse } from 'yaml';
import { IngestConfig } from './config';
import { MediaIngestProvider } from './MediaIngestProvider';
import { ScanDeriver } from './ScanDeriver';

const named = (name: string) => Object.assign(new Error(name), { name });

/** A Temporal that only remembers, with a worker that is done when a test says so. */
function fakeTemporal() {
  const runs = new Map<string, any>();
  const calls = { start: 0, describe: 0 };
  let isDown = false;
  const client = {
    withDeadline: (_deadline: unknown, fn: () => unknown) => fn(),
    workflow: {
      start: async (_type: string, { workflowId, args, memo }: any) => {
        calls.start += 1;
        if (runs.get(workflowId)?.status === 'RUNNING') {
          throw named('WorkflowExecutionAlreadyStartedError');
        }
        runs.set(workflowId, { status: 'RUNNING', input: args[0], memo });
      },
      getHandle: (id: string) => ({
        describe: async () => {
          calls.describe += 1;
          const run = runs.get(id);
          if (!run) {
            throw named('WorkflowNotFoundError');
          }
          return { status: { name: run.status }, memo: run.memo };
        },
        result: async () => {
          const { failure, result } = runs.get(id);
          if (failure) {
            throw failure;
          }
          return result;
        },
      }),
    },
  };
  return {
    runs,
    calls,
    setDown: (down: boolean) => {
      isDown = down;
    },
    service: {
      getClient: async () => {
        if (isDown) {
          throw new Error('Could not connect to Temporal');
        }
        return client;
      },
    } as any,
  };
}

async function setup(options: Partial<IngestConfig> = {}, derive: object = {}) {
  const config = new ConfigReader({
    temporal: { connections: [{ name: 'local', address: 'x:1' }] },
    s3: { buckets: [{ name: 'acme-media' }] },
    media: {
      stores: [{ name: 'archive', type: 's3', bucket: 'acme-media' }],
      ingest: [
        {
          id: 'archive',
          store: 'archive',
          layout: 'folder',
          derive: { thumbnail: true, proxy: true, ...derive },
        },
      ],
    },
  });
  const stores = createMediaStoresService({
    config,
    s3: createInMemoryS3Service({ config }),
    gcs: createInMemoryGcsService({ config }),
  });
  const store = await stores.store('archive');
  const temporal = fakeTemporal();
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);
  const catalog = new Map<string, Entity>();
  const create = () => {
    const provider = new MediaIngestProvider({
      store,
      logger,
      config: {
        id: 'archive',
        store: 'archive',
        path: '',
        layout: 'folder',
        defaults: { owner: 'group:default/studio' },
        schedule: { frequency: { minutes: 1 }, timeout: { minutes: 1 } },
        ...options,
      },
      deriver: new ScanDeriver({
        scanId: 'archive',
        deriver: new MediaDeriver({
          config,
          temporal: temporal.service,
          stores,
        }),
        logger,
      }),
      taskRunner: { run: async () => {} },
    });
    const scan = async () => {
      await provider.connect({
        refresh: async () => {},
        applyMutation: async (mutation: EntityProviderMutation) => {
          if (mutation.type === 'full') {
            catalog.clear();
            mutation.entities.forEach(({ entity }) =>
              catalog.set(entity.metadata.name, entity),
            );
          }
        },
      });
      await provider.sync();
    };
    return { scan };
  };
  const put = (path: string, body = 'x') =>
    store.put(path, Buffer.from(body), {
      contentType: 'application/octet-stream',
    });
  return {
    ...temporal,
    store,
    create,
    put,
    ...create(),
    spec: (name: string) => catalog.get(name)!.spec as any,
    errors: () => logger.error.mock.calls.map(([message]) => message),
    text: async (path: string) => {
      const chunks = [];
      for await (const chunk of await store.read(path)) chunks.push(chunk);
      return Buffer.concat(chunks as Buffer[]).toString();
    },
  };
}

const details = { duration: 93.5, width: 1920, height: 1080, codec: 'prores' };

describe('ScanDeriver', () => {
  it('has missing files made once, and adds them and what is known', async () => {
    const test = await setup({ writeTo: { type: 'sidecar' } });
    await test.put('beach/clip.mov');
    await test.scan();
    expect(test.spec('beach').files).toHaveLength(1);
    const [run] = test.runs.values();
    expect(run.input).toEqual({
      type: 'video',
      store: 'archive',
      source: { path: 'beach/clip.mov', etag: expect.any(String) },
      thumbnail: 'beach/thumb.jpg',
      proxy: 'beach/proxy.mp4',
    });
    await test.scan();
    expect(test.calls.start).toBe(1);

    await test.put('beach/thumb.jpg');
    await test.put('beach/proxy.mp4');
    Object.assign(run, { status: 'COMPLETED', result: details });
    await test.scan(); // One scan is enough for both the files and the details.
    expect(test.spec('beach')).toMatchObject({
      duration: 93.5,
      files: [
        { role: 'original', width: 1920, height: 1080, codec: 'prores' },
        { role: 'proxy', path: 'beach/proxy.mp4' },
        { role: 'thumbnail', path: 'beach/thumb.jpg' },
      ],
    });
    expect(parse(await test.text('beach/asset.yaml')).spec).toMatchObject({
      duration: 93.5,
      files: [{ path: 'clip.mov', codec: 'prores' }, {}, {}],
    });
    const { describe: asked } = test.calls;
    await test.scan();
    expect(test.calls).toEqual({ start: 1, describe: asked });
  });

  it('keeps details that someone changed', async () => {
    const test = await setup({ writeTo: { type: 'sidecar' } });
    await test.put('beach/clip.mov');
    await test.scan();
    const text = await test.text('beach/asset.yaml');
    await test.put(
      'beach/asset.yaml',
      text.replace('spec:\n', 'spec:\n  duration: 12 # by hand\n'),
    );
    const [run] = test.runs.values();
    Object.assign(run, { status: 'COMPLETED', result: details });
    await test.scan();
    expect(test.spec('beach').duration).toBe(12);
    expect(await test.text('beach/asset.yaml')).toContain('12 # by hand');
  });

  it('says why a file failed once, and only tries again for a new version', async () => {
    const test = await setup();
    await test.put('beach/clip.mov');
    await test.scan();
    const [run] = test.runs.values();
    const cause = Object.assign(new Error("The file can't be read: no moov"), {
      type: 'MediaProblem',
    });
    Object.assign(run, {
      status: 'FAILED',
      failure: Object.assign(new Error('Workflow failed'), { cause }),
    });
    await test.scan();
    await test.scan();
    await test.create().scan(); // As after a restart.
    expect(test.calls.start).toBe(1);
    const message =
      "Could not make a thumbnail or proxy of beach/clip.mov: The file can't be read: no moov";
    expect(test.errors()).toEqual([message, message]);

    await test.put('beach/clip.mov', 'another');
    await test.scan();
    expect(test.calls.start).toBe(2);
  });

  it("doesn't make a file again that someone deleted", async () => {
    const test = await setup();
    await test.put('beach/clip.mov');
    await test.scan();
    const [run] = test.runs.values();
    Object.assign(run, { status: 'COMPLETED', result: details });
    await test.scan();
    await test.create().scan();
    expect(test.calls.start).toBe(1);
  });

  it('scans as always while Temporal is down, and catches up', async () => {
    const test = await setup();
    test.setDown(true);
    await test.put('beach/clip.mov');
    await test.put('dunes/clip.mov');
    await test.scan();
    await test.scan();
    expect(test.spec('dunes').files).toHaveLength(1);
    expect(test.errors()).toEqual([
      expect.stringContaining('waits for the next scan'),
    ]);
    test.setDown(false);
    await test.scan();
    expect(test.runs.size).toBe(2);
  });

  it('leaves out assets that it would not add the files to', async () => {
    const test = await setup();
    const yaml = (spec: string) =>
      `apiVersion: media.beverts312.io/v1alpha1\nkind: MediaAsset\n${spec}`;
    await test.put('listed/clip.mov');
    await test.put(
      'listed/asset.yaml',
      yaml(
        'spec:\n  files:\n    - { role: original, path: clip.mov, mimeType: video/quicktime }\n',
      ),
    );
    await test.put('broken/clip.mov');
    await test.put('broken/asset.yaml', 'nonsense');
    await test.put('titled/clip.mov');
    await test.put('titled/asset.yaml', yaml('metadata:\n  title: Mine\n'));
    await test.scan();
    expect([...test.runs.values()].map(r => r.input.source.path)).toEqual([
      'titled/clip.mov',
    ]);
  });
});
