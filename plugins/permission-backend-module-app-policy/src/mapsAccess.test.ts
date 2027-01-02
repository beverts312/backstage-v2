import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { permissionsServiceFactory } from '@backstage/backend-defaults/permissions';
import catalogBackend from '@backstage/plugin-catalog-backend';
import permissionBackend from '@backstage/plugin-permission-backend';
import catalogPeopleModule from '@beverts312/backstage-plugin-catalog-backend-module-contacts';
import catalogMediaModule from '@beverts312/backstage-plugin-catalog-backend-module-media';
import catalogPlacesModule from '@beverts312/backstage-plugin-catalog-backend-module-places';
import mapsBackend from '@beverts312/backstage-plugin-maps-backend';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { httpAuth } from './__testUtils__/httpAuth';
import appPolicy from './index';

const READER = 'user:default/reader';

const entities = [
  {
    apiVersion: 'places.beverts312.io/v1alpha1',
    kind: 'Place',
    metadata: { name: 'house' },
    spec: {
      type: 'building',
      owner: 'user:default/reader',
      address: { city: 'Denver' },
    },
  },
  {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: { name: 'jane', namespace: 'people' },
    spec: { memberOf: [], details: { location: 'Springfield, IL' } },
  },
];

// With the real catalog and policy, which are what hides people.
describe('who may see people through the maps API', () => {
  let dir: string;
  let backend: Awaited<ReturnType<typeof startTestBackend>>;

  const list = async (user: string) => {
    const { body } = await request(backend.server)
      .get('/api/maps/locations')
      .set('Authorization', mockCredentials.user.header(user))
      .expect(200);
    return body;
  };

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'maps-access-'));
    const target = join(dir, 'entities.yaml');
    writeFileSync(
      target,
      entities.map(entity => JSON.stringify(entity)).join('\n---\n'),
    );
    backend = await startTestBackend({
      features: [
        mockServices.rootConfig.factory({
          data: {
            permission: { enabled: true },
            people: { readers: [READER] },
            // Without a key, so nothing is sent to Google.
            maps: { people: { enabled: true } },
            catalog: {
              rules: [{ allow: ['Place', 'User'] }],
              locations: [{ type: 'file', target }],
            },
          },
        }),
        httpAuth,
        permissionsServiceFactory,
        permissionBackend,
        appPolicy,
        catalogBackend,
        catalogPeopleModule,
        // The policy uses its rules.
        catalogMediaModule,
        catalogPlacesModule,
        mapsBackend,
      ],
    });
    const deadline = Date.now() + 20_000;
    while ((await list(READER)).items.length < 2) {
      if (Date.now() > deadline) {
        throw new Error('Timed out');
      }
      await new Promise(done => setTimeout(done, 100));
    }
  }, 60_000);

  afterAll(async () => {
    await backend?.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('shows them to readers', async () => {
    const { items } = await list(READER);
    expect(items.map((item: any) => item.entityRef)).toEqual([
      'place:default/house',
      'user:people/jane',
    ]);
  });

  it('gives others no hint of them, not even a count', async () => {
    expect(await list('user:default/stranger')).toEqual({
      items: [
        {
          entityRef: 'place:default/house',
          type: 'building',
          title: 'house',
          address: 'Denver',
          // As there is no key to look it up with.
          lookupFailed: true,
        },
      ],
    });
  });
});
