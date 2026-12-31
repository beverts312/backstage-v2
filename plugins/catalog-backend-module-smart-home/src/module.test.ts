import { createBackendModule } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import {
  catalogProcessingExtensionPoint,
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import catalogModulePlaces from '@beverts312/backstage-plugin-catalog-backend-module-places';
import { DeviceDescription } from '@beverts312/backstage-plugin-smart-home-common';
import {
  createDeviceEntity,
  createDeviceEntityProvider,
} from '@beverts312/backstage-plugin-smart-home-node';
import request from 'supertest';
import { catalogModuleSmartHome } from './module';

const annotations = {
  'backstage.io/managed-by-location': 'test:x',
  'backstage.io/managed-by-origin-location': 'test:x',
};
const place = (name: string, spec: object): Entity => ({
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name, annotations },
  spec: { owner: 'home', ...spec },
});
const oldLamp: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'lamp', annotations },
  spec: { type: 'acme-light', owner: 'home' },
};
const lamp: DeviceDescription = {
  deviceId: '1',
  name: 'Lamp',
  type: 'light',
  capabilities: { light: { brightness: true, color: false } },
};
const device = (name: string, more: object = {}) =>
  createDeviceEntity({
    entityName: name,
    provider: 'acme',
    vendor: 'Acme',
    device: lamp,
    owner: 'group:default/home',
    location: 'acme:account',
    ...more,
  });

const full = (name: string, entities: Entity[]) => ({
  type: 'full' as const,
  entities: entities.map(entity => ({ entity, locationKey: name })),
});

async function start(providers: EntityProvider[]) {
  const { server } = await startTestBackend({
    features: [
      catalogPlugin,
      mockServices.rootConfig.factory({ data: {} }),
      catalogModulePlaces,
      catalogModuleSmartHome,
      createBackendModule({
        pluginId: 'catalog',
        moduleId: 'test-entities',
        register(reg) {
          reg.registerInit({
            deps: { catalog: catalogProcessingExtensionPoint },
            init: async ({ catalog }) => catalog.addEntityProvider(providers),
          });
        },
      }),
    ],
  });
  const getAll = async (): Promise<Entity[]> =>
    (await request(server).get('/api/catalog/entities')).body;
  return {
    refs: async () => (await getAll()).map(e => stringifyEntityRef(e)).sort(),
    relationsOf: async (ref: string) =>
      (await getAll())
        .filter(entity => stringifyEntityRef(entity) === ref)
        .flatMap(entity => entity.relations ?? [])
        .map(({ type, targetRef }) => `${type} ${targetRef}`),
  };
}

/** Until it is as expected, or fails with what is different. */
async function eventually(check: () => Promise<void>) {
  const deadline = Date.now() + 20_000;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() > deadline) {
        throw error;
      }
      await new Promise(done => {
        setTimeout(done, 100);
      });
    }
  }
}

describe('catalogModuleSmartHome', () => {
  it('adds devices to a real catalog, and to places', async () => {
    const entities = [
      place('house', { type: 'building' }),
      place('office', {
        type: 'room',
        parent: 'house',
        contents: [{ ref: 'device:lamp' }],
      }),
      device('lamp', { dependsOn: ['bridge'] }),
      device('strip', {
        annotations: { 'places.beverts312.io/located-in': 'office' },
      }),
      device('bridge', {
        device: { ...lamp, type: 'bridge', capabilities: {} },
      }),
      { ...device('broken'), spec: { type: 'light' } },
    ];
    const { refs, relationsOf } = await start([
      {
        getProviderName: () => 'test',
        connect: connection => connection.applyMutation(full('test', entities)),
      },
    ]);
    await eventually(async () => {
      expect(await relationsOf('device:default/lamp')).toEqual([
        'dependsOn device:default/bridge',
        'ownedBy group:default/home',
        'partOf place:default/office',
      ]);
      expect(await relationsOf('device:default/strip')).toEqual([
        'ownedBy group:default/home',
        'partOf place:default/office',
      ]);
      expect(await relationsOf('device:default/bridge')).toEqual([
        'dependencyOf device:default/lamp',
        'ownedBy group:default/home',
      ]);
    });
    // The broken one is left out, and everything else is there.
    expect(await refs()).toEqual([
      'device:default/bridge',
      'device:default/lamp',
      'device:default/strip',
      'place:default/house',
      'place:default/office',
    ]);
  }, 30_000);

  it('replaces the resources of a provider that keeps its name', async () => {
    let connection!: EntityProviderConnection;
    const { refs } = await start([
      {
        getProviderName: () => 'acme',
        connect: async given => {
          connection = given;
          await connection.applyMutation(full('acme', [oldLamp]));
        },
      },
    ]);
    await eventually(async () =>
      expect(await refs()).toEqual(['resource:default/lamp']),
    );

    const provider = createDeviceEntityProvider({
      name: 'acme',
      listEntities: async () => [device('lamp')],
      logger: mockServices.logger.mock(),
      taskRunner: { run: async () => {} },
    });
    await provider.connect(connection);
    await eventually(async () =>
      expect(await refs()).toEqual(['device:default/lamp']),
    );
    provider.stop();
  }, 30_000);
});
