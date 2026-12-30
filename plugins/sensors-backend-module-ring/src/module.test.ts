import {
  createBackendPlugin,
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
  RingService,
  ringServiceRef,
} from '@beverts312/backstage-plugin-ring-node';
import {
  FAKE_RING,
  FakeRing,
  RunningFakeRing,
} from '@beverts312/backstage-plugin-ring-node/testUtils';
import sensorsPlugin from '@beverts312/backstage-plugin-sensors-backend';
import request from 'supertest';
import { sensorsModuleRing } from './module';

const entity = (name: string, id: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, annotations: { 'sensors.beverts312.io/id': `ring/${id}` } },
  spec: { type: 'ring-camera', measures: ['motion'] },
});
const entities = [
  entity('door', FAKE_RING.doorbell),
  entity('shed', FAKE_RING.offlineCamera),
];
const TOKEN_KEY = 'k'.repeat(32);

describe('sensorsModuleRing', () => {
  let ringApi: RunningFakeRing;
  let fake: FakeRing;
  beforeEach(async () => {
    fake = new FakeRing();
    ringApi = await fake.listen();
  });
  afterEach(() => ringApi.close());

  async function start(options: { isConfigured?: boolean } = {}) {
    const { clientId, clientSecret, hmacKey } = FAKE_RING;
    const publish = jest.fn(async (_: any) => {});
    let ring: RingService | undefined;
    const { server } = await startTestBackend({
      features: [
        sensorsPlugin,
        sensorsModuleRing,
        // As `ring-backend` does.
        createBackendPlugin({
          pluginId: 'ring',
          register(env) {
            env.registerInit({
              deps: { service: ringServiceRef },
              async init({ service }) {
                ring = service;
                if (service.isConfigured()) {
                  service.useLinkStore(fake.createLinkStore(TOKEN_KEY));
                }
              },
            });
          },
        }),
        mockServices.rootConfig.factory({
          data: {
            sensors: { readers: ['group:default/home'] },
            ...(options.isConfigured !== false && {
              ring: {
                ...{ clientId, clientSecret, hmacKey },
                tokenKey: TOKEN_KEY,
                apiUrl: ringApi.url,
              },
            }),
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
        .send({ entityRefs: [`resource:default/${name}`] });
      return body.items[0];
    };
    return { get, publish, ring: ring! };
  }

  // Well under the 5 minutes between polls.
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

  it('shows motion without a poll, once the account can be used', async () => {
    const { get, publish, ring } = await start();
    await waitFor(async () =>
      expect((await get('door')).state).toEqual({
        reachable: true,
        readings: {},
      }),
    );
    expect((await get('shed')).state).toEqual({
      reachable: false,
      readings: {},
    });
    publish.mockClear();

    const at = new Date().toISOString();
    const deviceId = FAKE_RING.doorbell;
    ring.publish({ type: 'motion', deviceId, at, detection: 'person' });
    const { state } = await get('door');
    expect(state.readings.motion).toMatchObject({
      detected: true,
      lastDetectedAt: at,
    });
    // Not what moved.
    expect(JSON.stringify(state)).not.toContain('person');
    await waitFor(async () =>
      expect(publish.mock.calls.map(([{ message }]) => message)).toEqual([
        { type: 'state', sensorIds: [`ring/${deviceId}`] },
      ]),
    );
  });

  it('does nothing without an app in the config', async () => {
    const { get } = await start({ isConfigured: false });
    expect(await get('door')).toMatchObject({
      problem: { reason: 'no-provider' },
    });
  });
});
