import { createServiceFactory } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { kasaPermissions } from '@beverts312/backstage-plugin-kasa-common';
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import { ubiquitiServiceRef } from '@beverts312/backstage-plugin-ubiquiti-node';
import { kasaPlugin } from './plugin';

it('registers its permissions, and connects to the devices', async () => {
  const fake = await FakeKasa.start();
  const { macAddress, host } = fake.sources.find(
    ({ entityRef }) => entityRef === FAKE_KASA.plug,
  )!;
  const permissionsRegistry = mockServices.permissionsRegistry.mock();
  const scheduler = mockServices.scheduler.mock();
  const backend = await startTestBackend({
    features: [
      kasaPlugin,
      permissionsRegistry.factory,
      scheduler.factory,
      catalogServiceMock.factory({
        entities: [
          {
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Resource',
            metadata: {
              name: 'plug',
              annotations: {
                'kasa.beverts312.io/device': 'true',
                'ubiquiti.beverts312.io/client-mac': macAddress,
              },
            },
          },
        ],
      }),
      createServiceFactory({
        service: ubiquitiServiceRef,
        deps: {},
        factory: () => ({
          listConsoles: () => [{ name: 'home' }],
          listSites: async () => [{ console: 'home', site: 'x', name: 'x' }],
          listDevices: async () => [],
          listClients: async () => [
            {
              console: 'home',
              site: 'x',
              id: '1',
              name: 'Plug',
              type: 'wireless' as const,
              macAddress,
              ipAddress: host,
            },
          ],
        }),
      }),
    ],
  });
  expect(permissionsRegistry.addPermissions).toHaveBeenCalledWith(
    kasaPermissions,
  );
  const [{ fn }] = scheduler.scheduleTask.mock.calls[0] as any;
  await fn();
  while (!fake.devices.plug.connections) {
    await new Promise(resolve => {
      setTimeout(resolve, 10);
    });
  }
  await backend.stop();
  await fake.close();
});
