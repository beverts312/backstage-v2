import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import mapsPlugin from '@beverts312/backstage-plugin-maps-backend';
import { readFileSync } from 'fs';
import { AddressInfo } from 'net';
import { resolve } from 'path';
import request from 'supertest';
import { parseAllDocuments } from 'yaml';
import { geocodingFixturesPlugin } from './geocodingFixtures';

const entities = ['places', 'people'].flatMap(name =>
  parseAllDocuments(
    readFileSync(resolve(__dirname, `../../examples/${name}.yaml`), 'utf8'),
  ).map(document => document.toJS()),
);

it('has an example at every precision, and one that is not found', async () => {
  const google = await startTestBackend({
    features: [geocodingFixturesPlugin],
  });
  const { port } = google.server.address() as AddressInfo;
  const { server } = await startTestBackend({
    features: [
      mapsPlugin,
      catalogServiceMock.factory({ entities }),
      mockServices.rootConfig.factory({
        data: {
          maps: {
            people: { enabled: true },
            geocoding: {
              apiKey: 'fake-key',
              apiUrl: `http://localhost:${port}/fixtures/geocoding`,
            },
          },
        },
      }),
    ],
  });
  const { body } = await request(server)
    .get('/api/maps/locations')
    .set('Authorization', mockCredentials.user.header())
    .expect(200);
  expect(
    Object.fromEntries(
      body.items.map((item: any) => [
        item.entityRef,
        item.position?.precision ?? 'not found',
      ]),
    ),
  ).toEqual({
    'place:default/example-house': 'address',
    'place:default/example-cabin': 'region',
    'place:default/example-workshop': 'not found',
    'user:people/jane-example': 'city',
    'user:people/john-example': 'region',
    'user:people/mary-example': 'country',
  });
});
