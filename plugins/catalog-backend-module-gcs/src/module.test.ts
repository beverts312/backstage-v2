import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import {
  createInMemoryGcsService,
  gcsServiceRef,
} from '@beverts312/backstage-plugin-gcs-node';
import request from 'supertest';
import { catalogModuleGcs } from './module';

const yaml = (kind: string, name: string, spec: object, title?: string) =>
  Buffer.from(
    JSON.stringify({
      apiVersion: 'backstage.io/v1alpha1',
      kind,
      metadata: { name, ...(title ? { title } : {}) },
      spec,
    }),
  );
const system = (name: string, title?: string) =>
  yaml('System', name, { owner: 'home' }, title);

describe('catalogModuleGcs', () => {
  async function start(providers?: object) {
    const data = {
      gcs: { buckets: [{ name: 'files' }] },
      catalog: {
        rules: [{ allow: ['User', 'System', 'Resource'] }],
        ...(providers ? { providers: { gcs: providers } } : {}),
      },
    } as any;
    const gcs = createInMemoryGcsService({ config: new ConfigReader(data) });
    const bucket = gcs.bucket('files');
    const put = (key: string, body: Buffer) =>
      bucket.put(key, body, { contentType: 'text/yaml' });
    await put('systems/a.yaml', system('a'));
    await put('systems/b.yaml', system('b'));
    await put('systems/user.yaml', yaml('User', 'mallory', { memberOf: [] }));
    await put(
      'other/db.yaml',
      yaml('Resource', 'db', { type: 'x', owner: 'home' }),
    );

    const scheduler = mockServices.scheduler();
    const { server } = await startTestBackend({
      features: [
        catalogPlugin,
        catalogModuleGcs,
        // Only runs tasks when told to.
        createServiceFactory({
          service: coreServices.scheduler,
          deps: {},
          factory: () => scheduler,
        }),
        mockServices.rootConfig.factory({ data }),
        createServiceFactory({
          service: gcsServiceRef,
          deps: { logger: coreServices.rootLogger },
          factory: () => gcs,
        }),
      ],
    });
    const refs = async () => {
      const { body } = await request(server).get('/api/catalog/entities');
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
    return {
      bucket,
      put,
      scan: (id: string) => scheduler.triggerTask(`gcs-provider:${id}:sync`),
      scheduler,
      refsWhen,
    };
  }

  it('does nothing without providers', async () => {
    const { scheduler } = await start();
    const tasks = await scheduler.getScheduledTasks();
    expect(tasks.filter(t => t.id.startsWith('gcs'))).toEqual([]);
  });

  it('stops the start for a bucket that is not in gcs.buckets', async () => {
    await expect(start({ x: { bucket: 'nope' } })).rejects.toThrow(
      /not in gcs\.buckets/,
    );
  });

  it('keeps a real catalog in sync with a bucket', async () => {
    const { bucket, put, scan, refsWhen } = await start({
      systems: { bucket: 'files', pattern: 'systems/*.yaml' },
      other: { bucket: 'files', pattern: 'other/**' },
    });
    // From the scan at startup. The user isn't there, although catalog.rules
    // allows it.
    const before = ['Resource:db', 'System:a', 'System:b'];
    expect(await refsWhen(before)).toEqual(before);

    await put('systems/c.yaml', system('c'));
    await put('systems/a.yaml', system('a', 'A2'));
    await bucket.delete('systems/b.yaml');
    await scan('systems');
    const after = ['Resource:db', 'System:A2', 'System:c'];
    expect(await refsWhen(after)).toEqual(after);
  }, 30_000);
});
