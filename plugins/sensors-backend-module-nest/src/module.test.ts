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
  FAKE_NEST,
  FakeNest,
  RunningFakeNest,
} from '@beverts312/backstage-plugin-nest-node/testUtils';
import sensorsPlugin from '@beverts312/backstage-plugin-sensors-backend';
import { sensorsExtensionPoint } from '@beverts312/backstage-plugin-sensors-node';
import request from 'supertest';
import { sensorsModuleNest } from './module';

const { heatCool, heatOnly, offline } = FAKE_NEST;

const entity = (name: string, id: string): Entity => ({
  apiVersion: 'smart-home.beverts312.io/v1alpha1',
  kind: 'Device',
  metadata: { name, annotations: { 'sensors.beverts312.io/id': id } },
  spec: { type: 'thermostat', measures: ['temperature', 'humidity'] },
});
const entities = [
  entity('living-room', `nest/${heatCool}`),
  entity('bedroom', `nest/${heatOnly}`),
  entity('garage', `nest/${offline}`),
  entity('other', 'other/1'),
];

/** Another vendor, which always works. */
const otherModule = createBackendModule({
  pluginId: 'sensors',
  moduleId: 'other',
  register(reg) {
    reg.registerInit({
      deps: { sensors: sensorsExtensionPoint },
      init: async ({ sensors }) =>
        sensors.addProvider({
          id: 'other',
          getStates: async () =>
            new Map([['1', { reachable: true, readings: {} }]]),
        }),
    });
  },
});

describe('sensorsModuleNest', () => {
  let fake: FakeNest;
  let google: RunningFakeNest;
  beforeEach(async () => {
    fake = new FakeNest({ eventDelayMs: 0, pullWaitMs: 50 });
    google = await fake.listen();
  });
  afterEach(() => google.close());

  async function start(options: { account?: boolean } = {}) {
    const { projectId, clientId, clientSecret, refreshToken, subscription } =
      FAKE_NEST;
    const nest = {
      projectId,
      clientId,
      clientSecret,
      refreshToken,
      events: { subscription },
      apiUrl: google.url,
    };
    const publish = jest.fn(async (_: any) => {});
    const { server } = await startTestBackend({
      features: [
        sensorsPlugin,
        sensorsModuleNest,
        otherModule,
        mockServices.rootConfig.factory({
          data: {
            sensors: { readers: ['group:default/home'] },
            ...(options.account !== false && { nest }),
          },
        }),
        mockServices.permissions.mock({
          authorize: async (requests: unknown[]) =>
            requests.map(() => ({ result: AuthorizeResult.ALLOW })) as any,
        }).factory,
        catalogServiceMock.factory({ entities }),
        createServiceFactory({
          service: signalsServiceRef,
          deps: {},
          factory: () => ({ publish }),
        }),
      ],
    });
    const get = async (name: string) => {
      const { body } = await request(server)
        .post('/api/sensors/sensors/by-refs')
        .set('Authorization', mockCredentials.user.header())
        .send({ entityRefs: [`device:default/${name}`] });
      return body.items[0];
    };
    return { get, publish };
  }

  // Well under the minute between polls.
  async function waitFor(check: () => Promise<void>) {
    const end = performance.now() + 4_000;
    for (;;) {
      try {
        await check();
        return;
      } catch (error) {
        if (performance.now() > end) throw error;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    }
  }

  it('gives what thermostats measure, and changes without a poll', async () => {
    const { get, publish } = await start();
    const observedAt = expect.any(String);
    await waitFor(async () =>
      expect(await get('living-room')).toMatchObject({
        state: {
          reachable: true,
          readings: {
            temperature: { value: 19.199997, observedAt },
            humidity: { value: 23, observedAt },
          },
        },
      }),
    );
    publish.mockClear();

    fake.changeThermostat(heatCool, { ambientTemperatureCelsius: 25 });
    await waitFor(async () =>
      expect((await get('living-room')).state.readings).toMatchObject({
        temperature: { value: 25 },
        humidity: { value: 23 },
      }),
    );
    expect(publish.mock.calls.map(([{ message }]) => message)).toEqual([
      { type: 'state', sensorIds: [`nest/${heatCool}`] },
    ]);
  });

  it('has the last readings of one that goes offline', async () => {
    const { get } = await start();
    await waitFor(async () =>
      expect(await get('bedroom')).toMatchObject({
        state: { reachable: true },
      }),
    );
    fake.setOnline(heatOnly, false);
    await waitFor(async () =>
      expect(await get('bedroom')).toMatchObject({
        state: {
          reachable: false,
          readings: { temperature: { value: 20.5 }, humidity: { value: 41 } },
        },
      }),
    );
    // It was never online, so nobody knows from when its readings are.
    expect(await get('garage')).toMatchObject({
      state: { reachable: false, readings: {} },
    });
  });

  it('only affects its own sensors when the account fails', async () => {
    fake.revokeSignIn();
    const { get } = await start();
    await waitFor(async () =>
      expect(await get('other')).toMatchObject({ state: { reachable: true } }),
    );
    expect(await get('bedroom')).toMatchObject({
      state: { reachable: false, readings: {} },
    });
  });

  it('adds nothing without an account', async () => {
    const { get } = await start({ account: false });
    expect(await get('bedroom')).toMatchObject({
      problem: { reason: 'no-provider' },
    });
  });
});
