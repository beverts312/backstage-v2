import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  FakeGithub,
  RunningFakeGithub,
} from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';
import { publishPullRequest } from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  FAKE_UNIFI,
  FakeUnifiConsole,
  RunningFakeUnifiConsole,
} from '@beverts312/backstage-plugin-ubiquiti-node/testUtils';
import request from 'supertest';
import { ubiquitiPlugin } from './plugin';

const urlOf = (site: string, console = 'home', list = 'devices') =>
  `/api/ubiquiti/consoles/${console}/sites/${site}/${list}`;
const CLIENTS = urlOf('default', 'home', 'clients');

const resource = (name: string, clientMac?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name,
    ...(clientMac && {
      annotations: { 'ubiquiti.beverts312.io/client-mac': clientMac },
    }),
  },
  spec: { type: 'appliance' },
});
const MEDIA_PLAYER_MAC = '00:00:5e:00:53:12';
const DOORBELL_MAC = '00:00:5e:00:53:13';
const SWITCH = 'ubiquiti-switch-00005e005302';
const ACCESS_POINT = 'ubiquiti-access-point-00005e005303';
const ASSOCIATIONS = 'ubiquiti-associations/home-default.yaml';
const associate = (entities: string) =>
  `site: resource:default/ubiquiti-site-home-default\nentities: ${entities}\n`;

describe('ubiquitiPlugin', () => {
  let fake: FakeUnifiConsole;
  let unifi: RunningFakeUnifiConsole;
  beforeEach(async () => {
    fake = new FakeUnifiConsole();
    unifi = await fake.listen();
  });
  let github: FakeGithub;
  let githubServer: RunningFakeGithub | undefined;
  afterEach(async () => {
    await unifi.close();
    await githubServer?.close();
    githubServer = undefined;
  });

  /** Puts a fake GitHub in the config, with a catalog repo. */
  async function catalogRepo(files: Record<string, string>, token?: string) {
    github = new FakeGithub(files);
    githubServer = await github.listen();
    return {
      integrations: {
        github: [
          {
            host: 'github.example',
            apiBaseUrl: githubServer.url,
            token: token ?? 'fake-token',
          },
        ],
      },
      catalogRepo: { url: 'https://github.example/me/catalog' },
    };
  }
  const propose = (branch: string, path: string, content: string) =>
    publishPullRequest({
      client: github,
      repo: { owner: 'me', name: 'catalog', branch: 'main' },
      branch,
      changes: [{ path, content }],
      baseSha: github.refs.get('heads/main')!,
      title: 'Import',
      body: '',
    });

  async function start(
    options: {
      allow?: string[];
      config?: object;
      repo?: Awaited<ReturnType<typeof catalogRepo>>;
      entities?: Entity[];
      /** Entities that only the plugin itself may read. */
      hidden?: string[];
    } = {},
  ) {
    const {
      allow = ['ubiquiti.device.read', 'ubiquiti.client.read'],
      entities = [],
      hidden = [],
      repo,
    } = options;
    const all = catalogServiceMock({ entities });
    const visible = catalogServiceMock({
      entities: entities.filter(e => !hidden.includes(e.metadata.name)),
    });
    const as = (caller: any) =>
      caller.credentials.principal.type === 'service' ? all : visible;
    const { server } = await startTestBackend({
      features: [
        ubiquitiPlugin,
        mockServices.rootConfig.factory({
          data: options.config ?? {
            integrations: repo?.integrations,
            ubiquiti: {
              catalogRepo: repo?.catalogRepo,
              consoles: [
                { name: 'home', host: unifi.url, apiKey: FAKE_UNIFI.apiKey },
              ],
            },
          },
        }),
        catalogServiceMock.mock({
          getEntities: (query, caller) => as(caller).getEntities(query),
          getEntitiesByRefs: (query, caller) =>
            as(caller).getEntitiesByRefs(query),
        }).factory,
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

  describe('clients', () => {
    async function clientsBy(options: Parameters<typeof start>[0]) {
      const app = await start(options);
      const { status, body } = await app.get(CLIENTS);
      expect(status).toBe(200);
      return new Map<string, any>(
        body.items.map((item: any) => [item.name, item]),
      );
    }

    it('lists what is connected, and to which device', async () => {
      const clients = await clientsBy({
        entities: [resource(SWITCH), resource(ACCESS_POINT)],
      });
      expect(clients.size).toBe(5);
      expect(clients.get('Hue Bridge')).toEqual({
        id: FAKE_UNIFI.hueBridge,
        name: 'Hue Bridge',
        type: 'wired',
        macAddress: 'ec:b5:fa:00:00:01',
        hasRandomizedMacAddress: false,
        ipAddress: '192.0.2.101',
        connectedAt: '2026-01-02T03:04:01Z',
        deviceRef: `resource:default/${SWITCH}`,
        catalog: { status: 'not-in-catalog' },
      });
      expect(clients.get("Jane's phone")).toMatchObject({
        type: 'wireless',
        hasRandomizedMacAddress: true,
        deviceRef: `resource:default/${ACCESS_POINT}`,
      });
      expect(clients.get('Travel laptop')).toEqual({
        id: FAKE_UNIFI.vpnLaptop,
        name: 'Travel laptop',
        type: 'vpn',
        hasRandomizedMacAddress: false,
        ipAddress: '192.0.2.105',
        connectedAt: '2026-01-02T03:04:05Z',
        catalog: { status: 'not-in-catalog' },
      });
    });

    it('finds them in the catalog, a file and pull requests', async () => {
      const repo = await catalogRepo({
        [ASSOCIATIONS]: associate(
          `[{ref: 'resource:hue-bridge-home', clientMac: 'EC:B5:FA:00:00:01'}]`,
        ),
      });
      await propose(
        'ubiquiti/import',
        'ubiquiti/home-default/doorbell.yaml',
        `not: [valid\n---\n${JSON.stringify(resource('bell', DOORBELL_MAC))}`,
      );
      await propose(
        'ubiquiti/associate',
        ASSOCIATIONS,
        associate(`[{ref: 'resource:phone', clientMac: '02-00-5E-00-53-14'}]`),
      );
      const clients = await clientsBy({
        repo,
        entities: [
          resource('tv', MEDIA_PLAYER_MAC.toUpperCase()),
          resource('hue-bridge-home'),
        ],
      });
      const statusOf = (name: string) => clients.get(name).catalog;
      expect(statusOf('Media player')).toEqual({
        status: 'in-catalog',
        entityRef: 'resource:default/tv',
      });
      expect(statusOf('Hue Bridge')).toEqual({
        status: 'in-catalog',
        entityRef: 'resource:default/hue-bridge-home',
      });
      expect(statusOf('Doorbell')).toEqual({
        status: 'in-pull-request',
        pullRequestUrl: 'https://github.com/me/catalog/pull/100',
      });
      expect(statusOf("Jane's phone")).toEqual({
        status: 'in-pull-request',
        pullRequestUrl: 'https://github.com/me/catalog/pull/101',
      });
      expect(statusOf('Travel laptop')).toEqual({ status: 'not-in-catalog' });
    });

    it('does not count an associated entity that is gone', async () => {
      const clients = await clientsBy({
        repo: await catalogRepo({
          [ASSOCIATIONS]: associate(
            `[{ref: 'resource:gone', clientMac: '${DOORBELL_MAC}'}]`,
          ),
        }),
      });
      expect(clients.get('Doorbell').catalog).toEqual({
        status: 'not-in-catalog',
      });
    });

    it('does not name entities that the caller may not read', async () => {
      const app = await start({
        repo: await catalogRepo({
          [ASSOCIATIONS]: associate(
            `[{ref: 'resource:secret-b', clientMac: '${DOORBELL_MAC}'}]`,
          ),
        }),
        entities: [
          resource('secret-a', MEDIA_PLAYER_MAC),
          resource('secret-b'),
          resource(SWITCH),
        ],
        hidden: ['secret-a', 'secret-b', SWITCH],
      });
      const { body, text } = await app.get(CLIENTS);
      const inCatalog = body.items.filter(
        (item: any) => item.catalog.status === 'in-catalog',
      );
      expect(inCatalog.map((item: any) => item.name)).toEqual([
        'Media player',
        'Doorbell',
      ]);
      expect(text).not.toMatch(/secret|ubiquiti-switch|entityRef|deviceRef/);
    });

    it.each([
      ['can not be read', {}, 'wrong-token'],
      ['has a file that is not valid', { [ASSOCIATIONS]: 'a: [' }, undefined],
    ])('says it is not sure when the repo %s', async (_, files, token) => {
      const clients = await clientsBy({
        repo: await catalogRepo(files, token),
        entities: [resource('tv', MEDIA_PLAYER_MAC)],
      });
      expect(
        ['Media player', 'Doorbell', 'Travel laptop'].map(
          name => clients.get(name).catalog.status,
        ),
      ).toEqual(['in-catalog', 'unknown', 'not-in-catalog']);
    });

    it('needs its own permission', async () => {
      const app = await start({ allow: ['ubiquiti.device.read'] });
      expect((await app.get(CLIENTS)).status).toBe(403);
      const none = mockCredentials.none.header();
      const anonymous = await app.get(CLIENTS).set('Authorization', none);
      expect(anonymous.status).toBe(401);
    });

    it('gives 404 for an unknown site, and 503 when offline', async () => {
      const app = await start();
      const unknown = await app.get(urlOf('nope', 'home', 'clients'));
      expect(unknown.status).toBe(404);
      await unifi.close();
      expect((await app.get(CLIENTS)).status).toBe(503);
    });
  });
});
