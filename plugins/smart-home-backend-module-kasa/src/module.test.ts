import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { createServiceFactory } from '@backstage/backend-plugin-api';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import smartHomePlugin from '@beverts312/backstage-plugin-smart-home-backend';
import { ubiquitiServiceRef } from '@beverts312/backstage-plugin-ubiquiti-node';
import request from 'supertest';
import module from '.';

const entity = (name: string, spec: object, annotations = {}) => ({
  apiVersion: 'smart-home.beverts312.io/v1alpha1',
  kind: 'Device',
  metadata: { name, annotations },
  spec: {
    type: 'power-strip',
    owner: 'group:default/home',
    provider: 'kasa',
    deviceId: FAKE_KASA.strip,
    capabilities: ['switch'],
    ...spec,
  },
});

describe('smartHomeModuleKasa', () => {
  it('switches what is in the catalog, and never what any entity protects', async () => {
    const fake = await FakeKasa.start();
    try {
      const { server } = await startTestBackend({
        features: [
          smartHomePlugin,
          module,
          catalogServiceMock.factory({
            entities: [
              entity('strip', { protected: [3] }),
              entity('same-strip', {}),
              entity(
                'old',
                { deviceId: FAKE_KASA.plug, type: 'plug' },
                { 'kasa.beverts312.io/protected': 'true' },
              ),
              entity('same-plug', { deviceId: FAKE_KASA.plug, type: 'plug' }),
            ],
          }),
          createServiceFactory({
            service: ubiquitiServiceRef,
            deps: {},
            factory: () => ({
              listConsoles: () => [{ name: 'home' }] as any,
              listSites: async () => [{}] as any,
              listDevices: async () => [],
              listClients: async () =>
                fake.sources.map(({ deviceId, host }) => ({
                  macAddress: deviceId,
                  ipAddress: host,
                })) as any,
            }),
          }),
          mockServices.scheduler.factory({
            includeInitialDelayedTasksOnStartup: true,
          }),
          mockServices.rootConfig.factory({
            data: { kasa: { pollInterval: { seconds: 2 } } },
          }),
        ],
      });
      const change = (name: string, on: object) =>
        request(server)
          .patch(`/api/smart-home/devices/default/${name}`)
          .set('Authorization', mockCredentials.user.header())
          .send({ switch: on });

      let status = 0;
      for (let i = 0; i < 100 && status !== 200; i++) {
        ({ status } = await change('strip', { on: true, outlet: 1 }));
        await new Promise(resolve => {
          setTimeout(resolve, 100);
        });
      }
      expect(status).toBe(200);
      const { commands } = fake.devices.strip;
      expect(commands).toHaveLength(1);

      for (const name of ['strip', 'same-strip']) {
        expect((await change(name, { on: true })).status).toBe(403);
        expect((await change(name, { on: true, outlet: 3 })).status).toBe(403);
      }
      // The old annotation doesn't count, but is not ignored either.
      expect((await change('old', { on: true })).status).toBe(400);
      expect((await change('same-plug', { on: true })).status).toBe(403);
      expect(commands).toHaveLength(1);
      expect(fake.devices.plug.commands).toEqual([]);
    } finally {
      await fake.close();
    }
  }, 30_000);
});
