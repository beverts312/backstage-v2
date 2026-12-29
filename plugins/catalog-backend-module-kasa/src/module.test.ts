import { createBackendPlugin } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
  TestDatabases,
} from '@backstage/backend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import {
  CatalogService,
  catalogServiceRef,
} from '@backstage/plugin-catalog-node';
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import { catalogModuleKasa } from './module';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

/** With the real catalog, as what matters is what it does with the changes. */
describe('catalogModuleKasa', () => {
  let fake: FakeKasa;
  let knex: Awaited<ReturnType<typeof databases.init>>;
  beforeEach(async () => {
    fake = await FakeKasa.start();
    knex = await databases.init('SQLITE_3');
  });
  afterEach(() => fake.close());

  async function start(hosts?: string[]) {
    let catalog!: CatalogService;
    const reader = createBackendPlugin({
      pluginId: 'reader',
      register(env) {
        env.registerInit({
          deps: { catalog: catalogServiceRef },
          async init(deps) {
            catalog = deps.catalog;
          },
        });
      },
    });
    const backend = await startTestBackend({
      features: [
        catalogPlugin,
        catalogModuleKasa,
        reader,
        mockServices.database.factory({ knex }),
        mockServices.rootConfig.factory({
          data: {
            catalog: { processingInterval: { seconds: 1 } },
            ...(hosts && { kasa: { hosts, pollInterval: '2s' } }),
          },
        }),
      ],
    });
    const titles = async () => {
      const { items } = await catalog.getEntities(undefined, {
        credentials: mockCredentials.service(),
      });
      return items.map(({ metadata }) => metadata.title).sort();
    };
    /** Gives what there is once it is as expected, or after a while. */
    const waitFor = async (expected: string[]) => {
      const deadline = Date.now() + 8_000;
      let actual = await titles();
      while (
        JSON.stringify(actual) !== JSON.stringify(expected) &&
        Date.now() < deadline
      ) {
        await new Promise(resolve => {
          setTimeout(resolve, 100);
        });
        actual = await titles();
      }
      return actual;
    };
    return { titles, waitFor, stop: () => backend.stop() };
  }

  it('keeps an offline device over a restart, until it leaves config', async () => {
    const { plug, switch: porch, dimmer } = fake.devices;
    const all = ['Coffee machine', 'Dining room', 'Porch light'];
    const hosts = [plug.host, porch.host, dimmer.host];

    let backend = await start(hosts);
    expect(await backend.waitFor(all)).toEqual(all);
    await backend.stop();

    plug.set({ online: false });
    porch.info.alias = 'Back light';
    backend = await start(hosts);
    // The others are updated meanwhile.
    expect(
      await backend.waitFor(['Back light', 'Coffee machine', 'Dining room']),
    ).toEqual(['Back light', 'Coffee machine', 'Dining room']);
    await backend.stop();

    backend = await start([porch.host, dimmer.host]);
    expect(await backend.waitFor(['Back light', 'Dining room'])).toEqual([
      'Back light',
      'Dining room',
    ]);
    await backend.stop();
  }, 60_000);

  it('does nothing without devices', async () => {
    const backend = await start();
    expect(await backend.titles()).toEqual([]);
    await backend.stop();
  });

  it('has a relation from an outlet to its strip', async () => {
    const backend = await start([fake.devices.strip.host]);
    expect(
      await backend.waitFor(['Desk lamp', 'Desk strip', 'Freezer', 'Monitor']),
    ).toEqual(['Desk lamp', 'Desk strip', 'Freezer', 'Monitor']);
    const relations = await knex('relations')
      .where({ type: 'dependsOn' })
      .pluck('target_entity_ref');
    expect(relations).toEqual(
      Array(3).fill(`resource:default/kasa-power-strip-${FAKE_KASA.strip}`),
    );
    await backend.stop();
  }, 30_000);
});
