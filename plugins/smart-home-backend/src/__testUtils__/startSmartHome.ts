import {
  createBackendModule,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';
import { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  applyDeviceChange,
  DeviceDescription,
  DeviceState,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  createDeviceEntity,
  DeviceProvider,
  DeviceProviderEvent,
  smartHomeExtensionPoint,
} from '@beverts312/backstage-plugin-smart-home-node';
import request from 'supertest';
import { smartHomePlugin } from '../plugin';

const read = (...names: string[]) => names.map(name => `smart-home.${name}`);
const EVERYONE = read('light.read', 'switch.read', 'thermostat.read');

/** What each user of these tests may do. */
export const USERS: Record<string, string[]> = {
  'user:default/admin': [
    ...EVERYONE,
    ...read('light.control', 'switch.control', 'thermostat.control'),
    ...read('sensor.read', 'camera.read', 'camera.view'),
  ],
  'user:default/guest': EVERYONE,
  'user:default/sensors': [...EVERYONE, ...read('sensor.read')],
  'user:default/viewer': [...EVERYONE, ...read('camera.view')],
  'user:default/nobody': [],
};
export const as = (name: string) =>
  mockCredentials.user.header(`user:default/${name}`);

/** A provider whose devices are in memory. */
export function createFakeProvider(
  id: string,
  devices: Record<
    string,
    { device: Omit<DeviceDescription, 'deviceId' | 'name'>; state: DeviceState }
  >,
  more: Partial<DeviceProvider> = {},
) {
  const states = new Map(
    Object.entries(devices).map(([key, { state }]) => [key, state]),
  );
  let listener: (event: DeviceProviderEvent) => void = () => {};
  const getStates = jest.fn(
    async (ids: string[]) => new Map(ids.map(key => [key, states.get(key)!])),
  );
  const provider = {
    id,
    title: `Fake ${id}`,
    getStatus: jest.fn(() => 'ok' as const),
    listDevices: jest.fn(async () =>
      Object.entries(devices).map(([deviceId, { device }]) => ({
        ...device,
        deviceId,
        name: deviceId,
      })),
    ),
    getStates,
    setState: jest.fn(async (deviceId, change) => {
      const next = applyDeviceChange(states.get(deviceId)!, change);
      states.set(deviceId, next);
      return next;
    }),
    subscribe: jest.fn(given => {
      listener = given;
      return () => {};
    }),
    ...more,
  } satisfies DeviceProvider;
  return {
    provider,
    /** Unless another one was given. */
    getStates,
    emit: (event: DeviceProviderEvent) => listener(event),
    /** The entities that its catalog module would provide. */
    entities: Object.entries(devices).map(([deviceId, { device }]) =>
      createDeviceEntity({
        entityName: `${id}-${deviceId}`,
        provider: id,
        vendor: id,
        device: { ...device, deviceId, name: deviceId },
        owner: 'group:default/home',
        location: `${id}:test`,
      }),
    ),
  };
}

export async function startSmartHome(options: {
  entities?: Entity[];
  providers?: DeviceProvider[];
  smartHome?: object;
}) {
  const { entities = [], providers = [], smartHome = {} } = options;
  const publish = jest.fn(async (_: any) => {});
  const audit: any[] = [];
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);
  const actions = actionsRegistryServiceMock();
  const permissionsRegistry = mockServices.permissionsRegistry.mock();
  const catalog = catalogServiceMock({ entities });
  const getEntitiesByRefs = jest.fn(catalog.getEntitiesByRefs.bind(catalog));
  const { server } = await startTestBackend({
    features: [
      smartHomePlugin,
      ...providers.map((provider, i) =>
        createBackendModule({
          pluginId: 'smart-home',
          moduleId: `test-${i}`,
          register(reg) {
            reg.registerInit({
              deps: { smartHome: smartHomeExtensionPoint },
              init: async deps => deps.smartHome.addProvider(provider),
            });
          },
        }),
      ),
      logger.factory,
      permissionsRegistry.factory,
      mockServices.rootConfig.factory({ data: { smartHome } }),
      mockServices.auditor.mock({
        createEvent: async ({ eventId, meta }: any) => ({
          success: async () => {
            audit.push({ eventId, ok: true, ...meta });
          },
          fail: async ({ error }: any) => {
            audit.push({ eventId, ok: false, error: error.message, ...meta });
          },
        }),
      }).factory,
      mockServices.permissions.mock({
        // Like the real one, which allows services anything.
        authorize: async (requests: any[], { credentials }: any) =>
          requests.map(({ permission }) => ({
            result:
              credentials.principal.type === 'service' ||
              USERS[credentials.principal.userEntityRef]?.includes(
                permission.name,
              )
                ? AuthorizeResult.ALLOW
                : AuthorizeResult.DENY,
          })) as any,
      }).factory,
      catalogServiceMock.mock({ getEntitiesByRefs }).factory,
      createServiceFactory({
        service: actionsRegistryServiceRef,
        deps: {},
        factory: () => actions,
      }),
      createServiceFactory({
        service: signalsServiceRef,
        deps: {},
        factory: () => ({ publish }),
      }),
    ],
  });
  return {
    actions,
    app: request(server),
    audit,
    getEntitiesByRefs,
    logger,
    permissionsRegistry,
    port: server.port(),
    publish,
    /** Asks for devices by the names of their entities. */
    getAll: async (user: string, names: string[]) =>
      (
        await request(server)
          .post('/api/smart-home/devices/by-refs')
          .set('Authorization', as(user))
          .send({ entityRefs: names.map(name => `device:default/${name}`) })
          .expect(200)
      ).body.items as any[],
  };
}
