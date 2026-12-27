import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  FAKE_UNIFI,
  FakeUnifiConsole,
  RunningFakeUnifiConsole,
} from '@beverts312/backstage-plugin-ubiquiti-node/testUtils';
import request from 'supertest';
import { ubiquitiPlugin } from './plugin';

const urlOf = (site: string, console = 'home') =>
  `/api/ubiquiti/consoles/${console}/sites/${site}/devices`;

describe('ubiquitiPlugin', () => {
  let fake: FakeUnifiConsole;
  let unifi: RunningFakeUnifiConsole;
  beforeEach(async () => {
    fake = new FakeUnifiConsole();
    unifi = await fake.listen();
  });
  afterEach(() => unifi.close());

  async function start(options: { allow?: string[]; config?: object } = {}) {
    const { allow = ['ubiquiti.device.read'] } = options;
    const { server } = await startTestBackend({
      features: [
        ubiquitiPlugin,
        mockServices.rootConfig.factory({
          data: options.config ?? {
            ubiquiti: {
              consoles: [
                { name: 'home', host: unifi.url, apiKey: FAKE_UNIFI.apiKey },
              ],
            },
          },
        }),
        mockServices.permissions.mock({
          authorize: async (requests: any[]) =>
            requests.map(({ permission }) => ({
              result: allow.includes(permission.name)
                ? AuthorizeResult.ALLOW
                : AuthorizeResult.DENY,
            })) as any,
        }).factory,
      ],
    });
    return request(server);
  }

  it('is healthy without config or sign-in', async () => {
    const app = await start({ config: {} });
    const response = await app
      .get('/api/ubiquiti/health')
      .set('Authorization', mockCredentials.none.header());
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('lists the devices of a site with their status', async () => {
    const app = await start();
    const { status, body } = await app.get(urlOf('default'));
    expect(status).toBe(200);
    expect(body.items).toHaveLength(4);
    expect(body.items[1]).toEqual({
      type: 'switch',
      macAddress: '00:00:5e:00:53:02',
      name: 'Office switch',
      model: 'USW 24',
      state: 'ONLINE',
      ipAddress: '192.0.2.2',
      firmwareVersion: '7.0.1',
    });
    expect(body.items[3].state).toBe('OFFLINE');
  });

  it('needs sign-in and the permission, before it says what there is', async () => {
    const app = await start({ allow: ['ubiquiti.client.read'] });
    const anonymous = await app
      .get(urlOf('default'))
      .set('Authorization', mockCredentials.none.header());
    expect(anonymous.status).toBe(401);
    for (const url of [urlOf('default'), urlOf('nope'), urlOf('x', 'work')]) {
      expect((await app.get(url)).status).toBe(403);
    }
  });

  it('gives 404 for an unknown site or console', async () => {
    const app = await start();
    expect((await app.get(urlOf('nope'))).status).toBe(404);
    expect((await app.get(urlOf('default', 'work'))).status).toBe(404);
  });

  it('gives 503 when the console is offline, without its address', async () => {
    const app = await start();
    await unifi.close();
    const response = await app.get(urlOf('default'));
    expect(response.status).toBe(503);
    expect(response.body.error.message).toBe(
      "The UniFi console 'home' can't be reached",
    );
    expect(response.text).not.toContain('127.0.0.1');
  });
});
