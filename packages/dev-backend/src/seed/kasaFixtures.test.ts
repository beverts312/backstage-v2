import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { createKasaService } from '@beverts312/backstage-plugin-kasa-node';
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import request from 'supertest';
import { parse } from 'yaml';
import { kasaFixturesPlugin } from './kasaFixtures';

const { kasa: DEV_CONFIG } = parse(
  readFileSync(resolve(__dirname, '../../app-config.yaml'), 'utf8'),
);

/** Ports that were free just now, in place of those in the dev app config. */
async function withFreePorts() {
  const fake = await FakeKasa.start();
  await fake.close();
  return { kasa: { ...DEV_CONFIG, hosts: fake.config.hosts } };
}

const startBackend = (data: object) =>
  startTestBackend({
    features: [kasaFixturesPlugin, mockServices.rootConfig.factory({ data })],
  });

it('has devices that work, and can be changed from outside', async () => {
  const data = await withFreePorts();
  expect(DEV_CONFIG.hosts).toHaveLength(data.kasa.hosts.length);
  const { server } = await startBackend(data);
  const kasa = createKasaService({
    config: new ConfigReader(data),
    logger: mockServices.logger.mock(),
  });
  const devices = await kasa.listDevices();
  expect(devices.filter(d => d.protected).map(({ name }) => name)).toEqual([
    'Desk strip',
    'Freezer',
  ]);
  await kasa.setState(FAKE_KASA.dimmer, { brightness: 10 });
  const changed = new Promise(resolveEvent => {
    kasa.subscribe(resolveEvent);
  });
  await request(server)
    .patch('/fixtures/kasa/strip')
    .send({ on: true, outlet: 1 })
    .expect(204);
  expect(await changed).toEqual({
    type: 'state',
    deviceIds: expect.arrayContaining([FAKE_KASA.outlets[0]]),
  });
  await request(server).patch('/fixtures/kasa/fridge').send({}).expect(404);
  await request(server)
    .patch('/fixtures/kasa/plug')
    .send({ on: 'yes' })
    .expect(400);
  await request(server)
    .patch('/fixtures/kasa/plug')
    .send({ brightness: 5 })
    .expect(400);
  kasa.stop();
});

it('starts when another backend has the ports', async () => {
  const data = await withFreePorts();
  await startBackend(data);
  await expect(startBackend(data)).resolves.toBeDefined();
});
