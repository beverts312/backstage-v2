import {
  createBackendModule,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  DefaultApiClient,
  MAX_SENSORS_PER_REQUEST,
  Measure,
  SensorState,
  sensorsPermissions,
} from '@beverts312/backstage-plugin-sensors-common';
import {
  SensorProvider,
  createSensorEntity,
  sensorsExtensionPoint,
} from '@beverts312/backstage-plugin-sensors-node';
import {
  FAKE_SENSOR,
  FakeSensorProvider,
} from '@beverts312/backstage-plugin-sensors-node/testUtils';
import request from 'supertest';
import { sensorsPlugin } from './plugin';

const BY_REFS = '/api/sensors/sensors/by-refs';
const observedAt = '2026-01-01T12:00:00.000Z';
const office: SensorState = {
  reachable: true,
  readings: {
    temperature: { value: 21, observedAt },
    motion: { detected: true, lastDetectedAt: observedAt, observedAt },
  },
};

const sensorEntity = (
  provider: string,
  id: string,
  measures: Measure[] = ['temperature', 'motion'],
) =>
  createSensorEntity({
    provider,
    id,
    title: id,
    owner: 'group:home',
    measures,
  });
const refOf = ({ metadata }: Entity) => `resource:default/${metadata.name}`;
const urlOf = (entity: Entity) =>
  `/api/sensors/sensors/resource/default/${entity.metadata.name}`;

const provider = (
  id: string,
  options: Partial<SensorProvider> = {},
): SensorProvider => ({
  id,
  getStates: async () => new Map([['office', office]]),
  ...options,
});

/** Modules of their own, as vendors have. */
const modulesFor = (providers: SensorProvider[]) =>
  providers.map((each, i) =>
    createBackendModule({
      pluginId: 'sensors',
      moduleId: `test-${i}`,
      register(reg) {
        reg.registerInit({
          deps: { sensors: sensorsExtensionPoint },
          init: async ({ sensors }) => sensors.addProvider(each),
        });
      },
    }),
  );

async function start(
  options: {
    allow?: boolean;
    entities?: Entity[];
    providers?: SensorProvider[];
    sensors?: object;
  } = {},
) {
  const {
    allow = true,
    entities = [],
    providers = [provider('acme')],
    sensors = { admins: ['group:default/admins'], readers: ['user:default/a'] },
  } = options;
  const publish = jest.fn(async (_: object) => {});
  const registry = mockServices.permissionsRegistry.mock();
  const catalog = catalogServiceMock({ entities });
  const getEntitiesByRefs = jest.spyOn(catalog, 'getEntitiesByRefs');
  const { server } = await startTestBackend({
    features: [
      sensorsPlugin,
      ...modulesFor(providers),
      registry.factory,
      mockServices.rootConfig.factory({ data: { sensors } }),
      mockServices.permissions.mock({
        authorize: async (requests: unknown[]) =>
          requests.map(() => ({
            result: allow ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
          })) as any,
      }).factory,
      catalogServiceMock.mock({
        getEntitiesByRefs: catalog.getEntitiesByRefs.bind(catalog),
      }).factory,
      createServiceFactory({
        service: signalsServiceRef,
        deps: {},
        factory: () => ({ publish }),
      }),
    ],
  });
  return {
    app: request(server),
    port: server.port(),
    getEntitiesByRefs,
    publish,
    registry,
  };
}

describe('sensorsPlugin', () => {
  it('is healthy without a provider or config', async () => {
    const { app, registry } = await start({ providers: [], sensors: {} });
    const { body } = await app
      .get('/api/sensors/health')
      .set('Authorization', mockCredentials.none.header());
    expect(body).toEqual({ status: 'ok' });
    expect(registry.addPermissions).toHaveBeenCalledWith(sensorsPermissions);
  });

  it('gives the state of one sensor, with what its entity measures', async () => {
    const both = sensorEntity('acme', 'office');
    const { app } = await start({ entities: [both] });
    expect((await app.get(urlOf(both)).expect(200)).body).toEqual({
      staleAfterMs: 7_200_000,
      state: office,
    });
    const one = await start({
      entities: [sensorEntity('acme', 'office', ['temperature'])],
      sensors: { staleAfter: '90m' },
    });
    expect((await one.app.get(urlOf(both)).expect(200)).body).toEqual({
      staleAfterMs: 5_400_000,
      state: {
        reachable: true,
        readings: { temperature: office.readings.temperature },
      },
    });
  });

  it('gives whether a door is open and whether there is a leak', async () => {
    const door = sensorEntity('fake', FAKE_SENSOR.contact, ['contact']);
    const leak = sensorEntity('fake', FAKE_SENSOR.leak, ['leak']);
    const fake = new FakeSensorProvider();
    const { app } = await start({ entities: [door, leak], providers: [fake] });
    fake.set(FAKE_SENSOR.contact, { contact: true });
    const readingsOf = async (entity: Entity) =>
      (await app.get(urlOf(entity)).expect(200)).body.state.readings;
    expect(await readingsOf(door)).toEqual({
      contact: {
        open: true,
        lastChangedAt: expect.any(String),
        observedAt: expect.any(String),
      },
    });
    expect(await readingsOf(leak)).toEqual({
      leak: { detected: false, observedAt: expect.any(String) },
    });
  });

  it('gives several through the client, and names those it cannot', async () => {
    const good = sensorEntity('acme', 'office');
    const unknown = sensorEntity('acme', 'gone');
    const uninstalled = sensorEntity('other', 'office');
    const broken = sensorEntity('acme', 'broken');
    broken.spec!.measures = ['smoke'];
    const lamp: Entity = {
      ...good,
      metadata: { name: 'lamp' },
    };
    const { port } = await start({
      entities: [good, unknown, uninstalled, broken, lamp],
    });
    const client = new DefaultApiClient({
      discoveryApi: {
        getBaseUrl: async () => `http://localhost:${port}/api/sensors`,
      },
    });
    const refs = [
      refOf(lamp),
      refOf(good),
      refOf(unknown),
      refOf(uninstalled),
      refOf(broken),
      'resource:default/nothing',
      'not a ref',
      refOf(good).toLocaleUpperCase('en-US'),
    ];
    const response = await client.getSensorsByRefs({
      body: { entityRefs: refs },
    });
    const { items } = await response.json();
    expect(items.map(({ entityRef }) => entityRef)).toEqual(refs);
    expect(items.map(item => item.problem?.reason ?? item.state)).toEqual([
      'not-a-sensor',
      office,
      'unknown-sensor',
      'no-provider',
      'invalid',
      'not-found',
      'invalid',
      office,
    ]);
    expect(items[4].problem!.message).toContain('spec.measures.0');
    expect(items[3].problem!.message).toContain("'other'");
  });

  it('answers 404 for one that has no state, and says why', async () => {
    const { app } = await start();
    const { status, body } = await app.get(
      urlOf(sensorEntity('acme', 'office')),
    );
    expect(status).toBe(404);
    expect(body.error.message).toMatch(/^There is no entity 'resource:/);
  });

  it('reads the catalog as the caller', async () => {
    const { app, getEntitiesByRefs } = await start();
    await app
      .get(urlOf(sensorEntity('acme', 'office')))
      .set('Authorization', mockCredentials.user.header('user:default/bob'));
    expect(getEntitiesByRefs.mock.calls[0][1]).toEqual({
      credentials: expect.objectContaining({
        principal: expect.objectContaining({
          userEntityRef: 'user:default/bob',
        }),
      }),
    });
  });

  it('gives nothing without permission, or to nobody', async () => {
    const entity = sensorEntity('acme', 'office');
    const { app, getEntitiesByRefs } = await start({
      allow: false,
      entities: [entity],
    });
    const body = { entityRefs: [refOf(entity)] };
    const none = mockCredentials.none.header();
    const answers = [
      await app.get(urlOf(entity)),
      await app.post(BY_REFS).send(body),
      await app.get(urlOf(entity)).set('Authorization', none),
      await app.post(BY_REFS).set('Authorization', none).send(body),
    ];
    expect(answers.map(({ status }) => status)).toEqual([403, 403, 401, 401]);
    expect(JSON.stringify(answers.map(a => a.body))).not.toContain('observed');
    expect(getEntitiesByRefs).not.toHaveBeenCalled();
  });

  it('limits how many can be asked for', async () => {
    const { app } = await start();
    const ask = async (count: number) => {
      const entityRefs = Array(count).fill('resource:default/x');
      return (await app.post(BY_REFS).send({ entityRefs })).status;
    };
    expect(await ask(0)).toBe(200);
    expect(await ask(MAX_SENSORS_PER_REQUEST)).toBe(200);
    expect(await ask(MAX_SENSORS_PER_REQUEST + 1)).toBe(400);
  });

  it('tells only admins and readers what changed, and not how', async () => {
    const fake = new FakeSensorProvider();
    const entity = sensorEntity('fake', FAKE_SENSOR.all);
    const { app, publish } = await start({
      entities: [entity],
      providers: [fake],
    });
    publish.mockClear();
    publish.mockRejectedValueOnce(new Error('must not matter'));
    fake.set(FAKE_SENSOR.climate, { humidity: 80 });
    fake.set(FAKE_SENSOR.all, { temperature: 30 });
    expect(publish.mock.calls.flat()).toEqual(
      ['fake/climate', 'fake/all'].map(id => ({
        recipients: {
          type: 'user',
          entityRef: ['group:default/admins', 'user:default/a'],
        },
        channel: 'sensors',
        message: { type: 'state', sensorIds: [id] },
      })),
    );
    const { body } = await app.get(urlOf(entity)).expect(200);
    expect(body.state.readings.temperature.value).toBe(30);
  });

  it('sends no signal by default', async () => {
    const entity = sensorEntity('acme', 'office');
    const { app, publish } = await start({ entities: [entity], sensors: {} });
    await app.get(urlOf(entity)).expect(200);
    expect(publish).not.toHaveBeenCalled();
  });

  it('is not affected by a provider that fails or never answers', async () => {
    const entities = ['acme', 'down', 'slow'].map(id =>
      sensorEntity(id, 'office'),
    );
    const { app } = await start({
      entities,
      providers: [
        provider('down', {
          getStates: async () => {
            throw new Error('down');
          },
        }),
        provider('slow', { getStates: () => new Promise(() => {}) }),
        provider('acme'),
      ],
    });
    const { body } = await app
      .post(BY_REFS)
      .send({ entityRefs: entities.map(refOf) })
      .expect(200);
    const unknown = { reachable: false, readings: {} };
    expect(body.items.map((item: any) => item.state)).toEqual([
      office,
      unknown,
      unknown,
    ]);
  });

  it.each([
    [
      'two with the same ID',
      [provider('acme'), provider('acme')],
      /two sensor providers with the ID 'acme'/,
    ],
    ['an invalid ID', [provider('Acme!')], /Sensor provider ID must be/],
    [
      'an interval that is too short',
      [provider('acme', { pollInterval: { seconds: 0 } })],
      /pollInterval of the sensor provider 'acme'/,
    ],
  ])('does not start with %s', async (_, providers, message) => {
    await expect(start({ providers })).rejects.toThrow(message);
  });
});
