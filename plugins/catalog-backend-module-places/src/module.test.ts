import { createBackendModule } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import request from 'supertest';
import { catalogModulePlaces } from './module';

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
const resource = (name: string, more: Record<string, string> = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, annotations: { ...annotations, ...more } },
  spec: { type: 'thing', owner: 'home' },
});

/** Provides entities the way that generated ones are, not from a file. */
const testEntities = (entities: Entity[]) =>
  createBackendModule({
    pluginId: 'catalog',
    moduleId: 'test-entities',
    register(reg) {
      reg.registerInit({
        deps: { catalog: catalogProcessingExtensionPoint },
        async init({ catalog }) {
          catalog.addEntityProvider({
            getProviderName: () => 'test',
            connect: connection =>
              connection.applyMutation({
                type: 'full',
                entities: entities.map(entity => ({
                  entity,
                  locationKey: 'test',
                })),
              }),
          });
        },
      });
    },
  });

describe('catalogModulePlaces', () => {
  it('adds places to a real catalog', async () => {
    const { server } = await startTestBackend({
      features: [
        catalogPlugin,
        mockServices.rootConfig.factory({ data: {} }),
        catalogModulePlaces,
        testEntities([
          place('house', { type: 'building' }),
          place('office', {
            type: 'room',
            parent: 'house',
            contents: [{ ref: 'lamp' }, { ref: 'nas' }],
          }),
          place('broken', { type: 'room' }),
          resource('lamp'),
          resource('nas', { 'places.beverts312.io/located-in': 'office' }),
        ]),
      ],
    });
    const relationsOf = async (kind: string, name: string) => {
      const { body } = await request(server).get(
        `/api/catalog/entities/by-name/${kind}/default/${name}`,
      );
      return (body.relations ?? []).map(
        (r: { type: string; targetRef: string }) => `${r.type} ${r.targetRef}`,
      );
    };

    const deadline = Date.now() + 20_000;
    while (
      (await relationsOf('place', 'office')).length < 4 &&
      Date.now() < deadline
    ) {
      await new Promise(done => setTimeout(done, 100));
    }

    // The nas is associated both ways, and has one relation.
    expect(await relationsOf('place', 'office')).toEqual([
      'hasPart resource:default/lamp',
      'hasPart resource:default/nas',
      'ownedBy group:default/home',
      'partOf place:default/house',
    ]);
    expect(await relationsOf('place', 'house')).toContain(
      'hasPart place:default/office',
    );
    for (const name of ['lamp', 'nas']) {
      expect(
        (await relationsOf('resource', name)).filter((r: string) =>
          r.startsWith('partOf'),
        ),
      ).toEqual(['partOf place:default/office']);
    }

    // The broken room is left out, and everything else is there.
    const { body } = await request(server).get('/api/catalog/entities');
    expect(body.map((e: Entity) => e.metadata.name).sort()).toEqual([
      'house',
      'lamp',
      'nas',
      'office',
    ]);
  }, 30_000);
});
