import { startTestBackend } from '@backstage/backend-test-utils';
import { parseEntityRef } from '@backstage/catalog-model';
import { FAKE_KASA } from '@beverts312/backstage-plugin-kasa-node/testUtils';
import { FAKE_UNIFI } from '@beverts312/backstage-plugin-ubiquiti-node/testUtils';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import request from 'supertest';
import { parseAllDocuments } from 'yaml';
import { kasaFixturesPlugin } from './kasaFixtures';
import { unifiFixturesPlugin } from './unifiFixtures';

const entities = parseAllDocuments(
  readFileSync(resolve(__dirname, '../../examples/kasa.yaml'), 'utf8'),
).map(document => document.toJS());

it('has the devices of examples/kasa.yaml on the fake UniFi console', async () => {
  const { server } = await startTestBackend({
    features: [unifiFixturesPlugin, kasaFixturesPlugin],
  });
  const { body } = await request(server)
    .get(
      `/fixtures/unifi/proxy/network/integration/v1/sites/${FAKE_UNIFI.cabin}/clients`,
    )
    .set('x-api-key', FAKE_UNIFI.apiKey)
    .expect(200);
  expect(
    entities.map(({ metadata: { name, title, annotations } }) => [
      name,
      title,
      annotations['ubiquiti.beverts312.io/client-mac'],
    ]),
  ).toEqual(
    body.data.map((client: any) => [
      parseEntityRef(client.id).name,
      client.name,
      client.macAddress,
    ]),
  );
  expect(entities).toHaveLength(Object.keys(FAKE_KASA).length);

  const change = (name: string, body_: object) =>
    request(server).patch(`/fixtures/kasa/${name}`).send(body_);
  await change('strip', { on: true, outlet: 1 }).expect(204);
  await change('fridge', {}).expect(404);
  await change('plug', { on: 'yes' }).expect(400);
  await change('plug', { brightness: 5 }).expect(400);
});
