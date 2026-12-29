import { databaseServiceFactory } from '@backstage/backend-defaults/database';
import {
  coreServices,
  createBackendModule,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import {
  createMockDirectory,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import {
  catalogProcessingExtensionPoint,
  DeferredEntity,
} from '@backstage/plugin-catalog-node';
import {
  createInMemoryGcsService,
  gcsServiceRef,
} from '@beverts312/backstage-plugin-gcs-node';
import request from 'supertest';
import { catalogModuleGcs } from './module';

const entity = (kind: string, name: string, spec: object, title?: string) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name, ...(title ? { title } : {}) },
  spec: { owner: 'home', ...spec },
});
const system = (name: string, title?: string) =>
  entity('System', name, {}, title);

/** Another source of entities, such as GitHub. */
const otherSource = (deferred: DeferredEntity) =>
  createBackendModule({
    pluginId: 'catalog',
    moduleId: 'other-source',
    register(reg) {
      reg.registerInit({
        deps: { catalog: catalogProcessingExtensionPoint },
        async init({ catalog }) {
          catalog.addEntityProvider({
            getProviderName: () => 'other-source',
            connect: connection =>
              connection.applyMutation({ type: 'full', entities: [deferred] }),
          });
        },
      });
    },
  });

describe('catalogModuleGcs', () => {
  const directory = createMockDirectory();
  let stop: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await stop?.();
    stop = undefined;
    directory.clear();
  });

  function createBuckets() {
    const gcs = createInMemoryGcsService({
      config: new ConfigReader({
        gcs: { buckets: [{ name: 'files' }, { name: 'more' }] },
      }),
    });
    const put = (key: string, body: object | string, bucket = 'files') =>
      gcs
        .bucket(bucket)
        .put(
          key,
          Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)),
          { contentType: 'text/yaml' },
        );
    return { gcs, put };
  }

  /** Starts a backend. The database is kept until the test ends. */
  async function start(
    gcs: ReturnType<typeof createBuckets>['gcs'],
    providers?: object,
    other?: DeferredEntity,
  ) {
    const scheduler = mockServices.scheduler();
    const backend = await startTestBackend({
      features: [
        catalogPlugin,
        ...(other ? [otherSource(other)] : []),
        catalogModuleGcs,
        databaseServiceFactory,
        // Only runs tasks when told to.
        createServiceFactory({
          service: coreServices.scheduler,
          deps: {},
          factory: () => scheduler,
        }),
        mockServices.rootConfig.factory({
          data: {
            backend: {
              database: {
                client: 'better-sqlite3',
                connection: { directory: directory.path },
              },
            },
            catalog: {
              rules: [{ allow: ['User', 'System', 'Resource'] }],
              ...(providers ? { providers: { gcs: providers } } : {}),
            },
          } as any,
        }),
        createServiceFactory({
          service: gcsServiceRef,
          deps: { logger: coreServices.rootLogger },
          factory: () => gcs,
        }),
      ],
    });
    stop = () => backend.stop();
    const refs = async (): Promise<string[]> => {
      const { body } = await request(backend.server).get(
        '/api/catalog/entities',
      );
      return body
        .map((e: any) => `${e.kind}:${e.metadata.title ?? e.metadata.name}`)
        .sort();
    };
    /** Gives the refs once they are as expected, or else after a while. */
    const refsWhen = async (expected: string[]) => {
      const deadline = Date.now() + 10_000;
      let now = await refs();
      while (`${now}` !== `${expected}` && Date.now() < deadline) {
        await new Promise(done => setTimeout(done, 50));
        now = await refs();
      }
      return now;
    };
    const scan = (id: string) =>
      scheduler.triggerTask(`gcs-provider:${id}:sync`);
    return { refsWhen, scan, scheduler };
  }

  it('does nothing without providers', async () => {
    const { scheduler } = await start(createBuckets().gcs);
    const tasks = await scheduler.getScheduledTasks();
    expect(tasks.filter(({ id }) => id.startsWith('gcs'))).toEqual([]);
  });

  it('stops the start for a bucket that is not in gcs.buckets', async () => {
    await expect(
      start(createBuckets().gcs, { x: { bucket: 'nope' } }),
    ).rejects.toThrow(/not in gcs\.buckets/);
  });

  it('keeps a real catalog in sync with a bucket', async () => {
    const { gcs, put } = createBuckets();
    await put('systems/a.yaml', system('a'));
    await put('systems/b.yaml', system('b'));
    await put('systems/user.yaml', entity('User', 'mallory', { memberOf: [] }));
    await put('other/db.yaml', entity('Resource', 'db', { type: 'x' }));
    const { refsWhen, scan } = await start(gcs, {
      systems: { bucket: 'files', pattern: 'systems/*.yaml' },
      other: { bucket: 'files', pattern: 'other/**' },
    });
    // From the scan at startup. The user isn't there, although catalog.rules
    // allows it.
    const before = ['Resource:db', 'System:a', 'System:b'];
    expect(await refsWhen(before)).toEqual(before);

    await put('systems/c.yaml', system('c'));
    await put('systems/a.yaml', system('a', 'A2'));
    await gcs.bucket('files').delete('systems/b.yaml');
    await scan('systems');
    const after = ['Resource:db', 'System:A2', 'System:c'];
    expect(await refsWhen(after)).toEqual(after);
  }, 30_000);

  it('keeps the entities of a file that is broken at a restart', async () => {
    const { gcs, put } = createBuckets();
    const providers = { x: { bucket: 'files' } };
    await put('a.yaml', system('a'));
    await put('b.yaml', system('b'));
    const first = await start(gcs, providers);
    const before = ['System:a', 'System:b'];
    expect(await first.refsWhen(before)).toEqual(before);
    await stop!();

    await put('a.yaml', 'a: [1');
    await put('b.yaml', system('b', 'B2'));
    const second = await start(gcs, providers);
    const during = ['System:B2', 'System:a'];
    expect(await second.refsWhen(during)).toEqual(during);

    await put('a.yaml', system('renamed'));
    await second.scan('x');
    const after = ['System:B2', 'System:renamed'];
    expect(await second.refsWhen(after)).toEqual(after);
  }, 60_000);

  it('removes the entities of a provider that left the config', async () => {
    const { gcs, put } = createBuckets();
    await put('a.yaml', system('a'));
    await put('b.yaml', system('b'), 'more');
    const x = { bucket: 'files' };
    const first = await start(gcs, { x, y: { bucket: 'more' } });
    const before = ['System:a', 'System:b'];
    expect(await first.refsWhen(before)).toEqual(before);
    await stop!();

    const second = await start(gcs, { x });
    expect(await second.refsWhen(['System:a'])).toEqual(['System:a']);
  }, 60_000);

  it('does not replace an entity from elsewhere', async () => {
    const { gcs, put } = createBuckets();
    await put('b.yaml', system('b'));
    const annotations = {
      'backstage.io/managed-by-location': 'test:x',
      'backstage.io/managed-by-origin-location': 'test:x',
    };
    const theirs = system('a', 'theirs');
    const { refsWhen, scan } = await start(
      gcs,
      { x: { bucket: 'files' } },
      {
        entity: { ...theirs, metadata: { ...theirs.metadata, annotations } },
        locationKey: 'other-source',
      },
    );
    const before = ['System:b', 'System:theirs'];
    expect(await refsWhen(before)).toEqual(before);

    await put('a.yaml', system('a', 'ours'));
    await put('c.yaml', system('c'));
    await scan('x');
    const after = ['System:b', 'System:c', 'System:theirs'];
    expect(await refsWhen(after)).toEqual(after);
  }, 30_000);

  it('goes on with the other providers if one fails', async () => {
    const { gcs, put } = createBuckets();
    await put('a.yaml', system('a'), 'more');
    const failing = {
      ...gcs.bucket('files'),
      name: 'files',
      prefix: '',
      list: async () => {
        throw new Error('no access');
      },
    };
    const { refsWhen, scan } = await start(
      {
        listBuckets: () => gcs.listBuckets(),
        bucket: name =>
          name === 'files' ? (failing as any) : gcs.bucket(name),
      },
      { bad: { bucket: 'files' }, good: { bucket: 'more' } },
    );
    expect(await refsWhen(['System:a'])).toEqual(['System:a']);
    await put('b.yaml', system('b'), 'more');
    await scan('bad');
    await scan('good');
    const after = ['System:a', 'System:b'];
    expect(await refsWhen(after)).toEqual(after);
  }, 30_000);
});
