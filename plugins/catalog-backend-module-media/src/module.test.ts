import { createBackendModule } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import request from 'supertest';
import { catalogModuleMedia } from './module';

const annotations = {
  'backstage.io/managed-by-location': 'test:x',
  'backstage.io/managed-by-origin-location': 'test:x',
};
const asset = (name: string, spec: object = {}): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name, annotations },
  spec: {
    type: 'image',
    owner: 'Studio',
    files: [
      {
        role: 'original',
        store: 'nas',
        path: `${name}.jpg`,
        mimeType: 'image/jpeg',
      },
    ],
    ...spec,
  },
});
const studio: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Group',
  metadata: { name: 'studio', annotations },
  spec: { type: 'team', children: [] },
};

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

describe('catalogModuleMedia', () => {
  it('adds media assets to a real catalog', async () => {
    const { server } = await startTestBackend({
      features: [
        catalogPlugin,
        mockServices.rootConfig.factory({ data: {} }),
        catalogModuleMedia,
        testEntities([
          studio,
          asset('broken', { access: { readers: [] } }),
          asset('private', { access: { readers: ['User:Jane'] } }),
          asset('public'),
        ]),
      ],
    });
    const list = async (filter = '') => {
      const { body } = await request(server).get(
        `/api/catalog/entities${filter && `?filter=${filter}`}`,
      );
      return body as Entity[];
    };
    const names = (entities: Entity[]) =>
      entities.map(e => e.metadata.name).sort();
    const studioRelations = async () =>
      (await list('kind=group'))[0]?.relations?.map(
        r => `${r.type} ${r.targetRef}`,
      ) ?? [];

    const deadline = Date.now() + 20_000;
    while (
      ((await list()).length < 3 || !(await studioRelations()).length) &&
      Date.now() < deadline
    ) {
      await new Promise(done => setTimeout(done, 100));
    }

    // The broken one, whose list of readers is empty, is left out.
    expect(names(await list())).toEqual(['private', 'public', 'studio']);
    // The group doesn't show that there is a private one.
    expect(await studioRelations()).toEqual([
      'ownerOf mediaasset:default/public',
    ]);
    // Refs can be searched by, however they were written.
    expect(names(await list('spec.access.readers=user:default/jane'))).toEqual([
      'private',
    ]);
    expect(names(await list('spec.owner=group:default/studio'))).toEqual([
      'private',
      'public',
    ]);
  }, 30_000);
});
