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
import { parse } from 'yaml';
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
const HUE_BRIDGE_MAC = 'ec:b5:fa:00:00:01';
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
      audit?: object[];
      /** Gets the refs of what the catalog is asked to read again. */
      refresh?: (ref: string) => Promise<void>;
      /** In the app config. */
      locations?: Array<{ type: string; target: string }>;
    } = {},
  ) {
    const {
      allow = ['ubiquiti.device.read', 'ubiquiti.client.read'],
      entities = [],
      hidden = [],
      audit = [],
      refresh = async () => {},
      locations = [],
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
            catalog: { locations },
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
          getEntityByRef: (ref, caller) => as(caller).getEntityByRef(ref),
          refreshEntity: refresh,
        }).factory,
        mockServices.auditor.mock({
          createEvent: async ({ eventId, meta }: any) => ({
            success: async (more: any) => {
              audit.push({ eventId, ok: true, ...meta, ...more?.meta });
            },
            fail: async ({ error }: any) => {
              audit.push({ eventId, ok: false, error: error.name, ...meta });
            },
          }),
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

  describe('importing clients', () => {
    const IMPORTS = urlOf('default', 'home', 'imports');
    const PREVIEW = `${IMPORTS}/preview`;
    const allow = ['ubiquiti.client.import'];
    const group = (name: string): Entity => ({
      ...resource(name),
      kind: 'Group',
      spec: { type: 'team', children: [] },
    });
    const system: Entity = {
      ...resource('network'),
      kind: 'System',
      spec: { owner: 'home' },
    };
    const room: Entity = {
      ...resource('hall'),
      apiVersion: 'places.beverts312.io/v1alpha1',
      kind: 'Place',
      spec: { type: 'room', owner: 'home', parent: 'house' },
    };
    const known = [group('home'), system, room];
    const doorbell = {
      macAddress: DOORBELL_MAC,
      name: 'front-door',
      title: 'Front door: "bell"',
      type: 'network-device',
      owner: 'home',
    };
    const player = {
      ...doorbell,
      macAddress: MEDIA_PLAYER_MAC,
      name: 'tv',
      title: undefined,
    };
    const DOORBELL_FILE = 'ubiquiti/home-default/front-door.yaml';

    const setup = async (
      options: Parameters<typeof start>[0] & {
        files?: Record<string, string>;
      } = {},
    ) => {
      const { files = { 'entities/a.yaml': 'a: 1' }, entities = [] } = options;
      return start({
        allow,
        repo: await catalogRepo(files),
        ...options,
        entities: [...known, ...entities],
      });
    };
    const send = (
      app: Awaited<ReturnType<typeof start>>,
      url: string,
      ...clients: object[]
    ) => app.post(url).send({ clients });
    const problemsOf = async (
      app: Awaited<ReturnType<typeof start>>,
      ...clients: object[]
    ) => {
      const { status, body } = await send(app, PREVIEW, ...clients);
      expect(status).toBe(200);
      return body.problems.map((problem: any) => [
        problem.field,
        problem.message,
      ]);
    };

    it('previews exactly what it then commits, in one pull request', async () => {
      const audit: any[] = [];
      const app = await setup({ audit });
      const main = github.refs.get('heads/main');
      const clients = [
        {
          ...doorbell,
          description: 'By the door',
          system: 'network',
          place: 'hall',
          kasaType: 'dimmer',
        },
        player,
      ];
      const preview = await send(app, PREVIEW, ...clients);
      expect(preview.body.problems).toEqual([]);
      expect(github.pulls).toEqual([]);

      const { status, body } = await send(app, IMPORTS, ...clients);
      expect([status, body]).toEqual([
        200,
        {
          status: 'created',
          pullRequestUrl: 'https://github.com/me/catalog/pull/100',
        },
      ]);
      expect(github.pulls).toHaveLength(1);
      const [pull] = github.pulls;
      expect(github.filesOn(pull.head)).toEqual({
        'entities/a.yaml': 'a: 1',
        ...Object.fromEntries(
          preview.body.files.map((f: any) => [f.path, f.content]),
        ),
      });
      expect(github.refs.get('heads/main')).toBe(main);

      const content = github.filesOn(pull.head)[DOORBELL_FILE];
      expect(content).toContain(`client-mac: '${DOORBELL_MAC}'`);
      expect(parse(content)).toEqual({
        apiVersion: 'smart-home.beverts312.io/v1alpha1',
        kind: 'Device',
        metadata: {
          name: 'front-door',
          title: 'Front door: "bell"',
          description: 'By the door',
          annotations: {
            'ubiquiti.beverts312.io/site':
              'resource:default/ubiquiti-site-home-default',
            'ubiquiti.beverts312.io/client-mac': DOORBELL_MAC,
            'places.beverts312.io/located-in': 'place:default/hall',
          },
        },
        spec: {
          type: 'dimmer',
          owner: 'group:default/home',
          system: 'system:default/network',
          provider: 'kasa',
          deviceId: DOORBELL_MAC,
          vendor: 'Kasa',
          capabilities: ['light'],
        },
      });
      expect(content).toContain(`deviceId: '${DOORBELL_MAC}'`);
      expect(
        github.filesOn(pull.head)['ubiquiti/home-default/tv.yaml'],
      ).not.toMatch(/located-in|kasa/);
      expect(pull.title).toBe(
        'Add 2 network clients from UniFi site home-default',
      );
      expect(pull.body).toContain('`home-default`');
      expect(pull.body).toContain('`user:default/mock`');
      expect(pull.body).toContain(`- \`tv\` \`${MEDIA_PLAYER_MAC}\``);
      expect(audit).toEqual([
        {
          eventId: 'client-import',
          ok: true,
          console: 'home',
          site: 'default',
          direct: false,
          clients: [
            { macAddress: DOORBELL_MAC, name: 'front-door' },
            { macAddress: MEDIA_PLAYER_MAC, name: 'tv' },
          ],
          ...body,
        },
      ]);
    });

    describe('directly', () => {
      const allowDirect = [...allow, 'ubiquiti.client.import-direct'];
      const location = (name: string, spec: object): Entity => ({
        ...resource(name),
        kind: 'Location',
        spec: spec as Entity['spec'],
      });
      const sendDirect = (
        app: Awaited<ReturnType<typeof start>>,
        ...clients: object[]
      ) => app.post(IMPORTS).send({ clients, direct: true });

      it('commits what it previewed, and has the catalog read it', async () => {
        const audit: any[] = [];
        const refreshed: string[] = [];
        const repoUrl = 'https://github.example/me/catalog/blob/main/';
        const app = await setup({
          audit,
          allow: allowDirect,
          refresh: async ref => {
            refreshed.push(ref);
          },
          // One that has found nothing yet is not in the catalog.
          locations: [
            { type: 'url', target: `${repoUrl}ubiquiti/**/*.yaml` },
            { type: 'url', target: 'https://github.example/me/x' },
            { type: 'file', target: './a.yaml' },
          ],
          entities: [
            location('one', { type: 'url', target: `${repoUrl}a/*.yaml` }),
            location('many', { type: 'url', targets: ['x', `${repoUrl}b`] }),
            location('other', {
              type: 'url',
              target: 'https://github.example/me/catalog-2/blob/main/a.yaml',
            }),
          ],
        });
        const clients = [{ ...doorbell, system: 'network' }, player];
        const preview = await send(app, PREVIEW, ...clients);
        const { status, body } = await sendDirect(app, ...clients);
        const sha = github.refs.get('heads/main')!;
        expect([status, body]).toEqual([
          200,
          {
            status: 'committed',
            commitUrl: `https://github.com/me/catalog/commit/${sha}`,
          },
        ]);
        expect(github.pulls).toEqual([]);
        expect(github.filesOn('main')).toEqual({
          'entities/a.yaml': 'a: 1',
          ...Object.fromEntries(
            preview.body.files.map((f: any) => [f.path, f.content]),
          ),
        });
        const { message } = github.commits.get(sha)!;
        expect(message).toMatch(/^Add 2 network clients from UniFi site/);
        expect(message).toContain('`user:default/mock`');
        expect(refreshed.sort()).toEqual([
          expect.stringMatching(/^location:default\/generated-\w{40}$/),
          'location:default/many',
          'location:default/one',
        ]);
        expect(audit).toEqual([
          expect.objectContaining({ ok: true, direct: true, ...body }),
        ]);

        // The second of two clicks finds the first.
        const again = await sendDirect(app, doorbell);
        expect(again.status).toBe(400);
        expect(again.body.error.message).toContain('already in the catalog');
      });

      it('needs both permissions', async () => {
        for (const only of allowDirect) {
          const app = await setup({ allow: [only] });
          const main = github.refs.get('heads/main');
          expect((await sendDirect(app, doorbell)).status).toBe(403);
          expect(github.refs.get('heads/main')).toBe(main);
        }
      });

      it('leaves a client that is in a pull request', async () => {
        const app = await setup({ allow: allowDirect });
        await send(app, IMPORTS, doorbell);
        const { status, body } = await sendDirect(app, doorbell);
        expect(status).toBe(400);
        expect(body.error.message).toContain('/me/catalog/pull/100');
      });

      it('says when the branch only takes pull requests', async () => {
        const app = await setup({ allow: allowDirect });
        github.protectedBranches.add('main');
        const { status, body } = await sendDirect(app, doorbell);
        expect([status, body.error.message]).toEqual([
          409,
          "The branch 'main' does not accept direct commits: Changes must be made through a pull request.",
        ]);
        expect((await send(app, IMPORTS, doorbell)).status).toBe(200);
      });

      it('has worked when the catalog can not be refreshed', async () => {
        const app = await setup({
          allow: allowDirect,
          refresh: async () => {
            throw new Error('Not now');
          },
          entities: [
            location('one', {
              type: 'url',
              target: 'https://github.example/me/catalog/blob/main/a.yaml',
            }),
          ],
        });
        expect((await sendDirect(app, doorbell)).body.status).toBe('committed');
      });
    });

    it('opens one pull request when sent twice, or by two at once', async () => {
      const app = await setup();
      const results = await Promise.all([
        send(app, IMPORTS, doorbell),
        send(app, IMPORTS, doorbell),
      ]);
      results.push(await send(app, IMPORTS, doorbell));
      expect(results.map(r => r.body.status).sort()).toEqual([
        'already-open',
        'already-open',
        'created',
      ]);
      expect(new Set(results.map(r => r.body.pullRequestUrl)).size).toBe(1);
      expect(github.pulls).toHaveLength(1);

      // A different import of the same client, or with the same name, is not.
      expect(
        await problemsOf(
          app,
          { ...doorbell, name: 'other' },
          { ...player, name: 'Front-Door' },
        ),
      ).toEqual([
        ['macAddress', expect.stringContaining('/me/catalog/pull/100')],
        ['name', expect.stringContaining('/me/catalog/pull/100')],
      ]);
    });

    it('shows a new pull request at once, and can try again after it is closed', async () => {
      const app = await setup({ allow: [...allow, 'ubiquiti.client.read'] });
      const statusNow = async () => {
        const { body } = await app.get(CLIENTS);
        return body.items.find((c: any) => c.macAddress === DOORBELL_MAC)
          .catalog.status;
      };
      expect(await statusNow()).toBe('not-in-catalog');
      await send(app, IMPORTS, doorbell);
      expect(await statusNow()).toBe('in-pull-request');

      github.pulls[0].state = 'closed';
      const again = await send(app, IMPORTS, doorbell);
      expect(again.body.status).toBe('created');
    });

    it('refuses a client that was merged but is not in the catalog yet', async () => {
      const app = await setup();
      await send(app, IMPORTS, doorbell);
      github.merge(100);
      expect(await problemsOf(app, doorbell)).toEqual([
        ['macAddress', 'This client is already in the catalog repo'],
        ['name', "The name 'front-door' is taken"],
      ]);
    });

    it('finds clashes with the catalog, also with what is hidden', async () => {
      const app = await setup({
        entities: [resource('front-door'), resource('x', MEDIA_PLAYER_MAC)],
        hidden: ['front-door', 'x'],
      });
      expect(await problemsOf(app, doorbell, player)).toEqual([
        ['name', "The name 'front-door' is taken"],
        ['macAddress', 'This client is already in the catalog'],
      ]);
    });

    it('finds clashes with the repo', async () => {
      const app = await setup({
        files: {
          [ASSOCIATIONS]: associate(
            `[{ref: 'resource:nas', clientMac: '${DOORBELL_MAC}'}]`,
          ),
          'elsewhere/all.yaml': `a: *nothing\n---\nkind: Resource\nmetadata: {name: TV}`,
        },
      });
      expect(await problemsOf(app, doorbell, player)).toEqual([
        ['macAddress', 'This client is already in the catalog repo'],
        ['name', "The name 'tv' is taken"],
      ]);
    });

    it('finds clashes in the import itself', async () => {
      const app = await setup();
      expect(await problemsOf(app, doorbell, doorbell)).toEqual([
        ['macAddress', 'This client is listed twice'],
        ['name', "The name 'front-door' is used twice"],
      ]);
    });

    it.each([
      [{ name: '../../evil' }, 'name', /1 to 63 letters/],
      [{ name: '' }, 'name', /1 to 63 letters/],
      [{ owner: 'nobody' }, 'owner', /'group:default\/nobody' is not in/],
      [{ owner: 'system:network' }, 'owner', /must be a group or user/],
      [{ system: 'nothing' }, 'system', /'system:default\/nothing' is not in/],
      [{ system: 'a b' }, 'system', /must be the name of a system/],
      [{ place: 'attic' }, 'place', /'place:default\/attic' is not in/],
      [{ place: 'system:network' }, 'place', /name of a building or room/],
      [{ macAddress: '00:00:5e:00:53:99' }, 'macAddress', /not connected/],
    ])('refuses %j, and opens nothing', async (change, field, message) => {
      const audit: any[] = [];
      const app = await setup({ audit });
      const entry = { ...doorbell, ...change };
      expect(await problemsOf(app, entry)).toEqual([
        [field, expect.stringMatching(message)],
      ]);
      const { status, body } = await send(app, IMPORTS, player, entry);
      expect(status).toBe(400);
      expect(body.error.message).toMatch(message);
      expect(github.pulls).toEqual([]);
      expect(audit).toMatchObject([{ ok: false, error: 'InputError' }]);
    });

    it('refuses a client that disconnected after the preview', async () => {
      const app = await setup();
      expect(await problemsOf(app, doorbell)).toEqual([]);
      fake.disconnectClient(FAKE_UNIFI.doorbell);
      const later = await setup();
      const { status, body } = await send(later, IMPORTS, doorbell);
      expect(status).toBe(400);
      expect(body.error.message).toBe(
        'front-door: This client is not connected any more',
      );
    });

    it('refuses VPN clients', async () => {
      fake.connectClient(FAKE_UNIFI.home, {
        id: 'vpn',
        type: 'VPN',
        name: 'Laptop',
        connectedAt: '2026-01-02T03:04:05Z',
        macAddress: '00:00:5E:00:53:77',
        access: { type: 'DEFAULT' },
      });
      const app = await setup();
      expect(
        await problemsOf(app, { ...doorbell, macAddress: '00:00:5e:00:53:77' }),
      ).toEqual([
        ['macAddress', 'Only wired and wireless clients can be imported'],
      ]);
      const without = { ...doorbell, macAddress: undefined };
      expect((await send(app, IMPORTS, without)).status).toBe(400);
    });

    it.each([
      ['nothing', []],
      ['an unknown field', [{ ...doorbell, kind: 'User' }]],
      ['no owner', [{ ...doorbell, owner: undefined }]],
    ])('rejects %s', async (_, clients) => {
      const app = await setup();
      expect((await send(app, PREVIEW, ...clients)).status).toBe(400);
      expect((await send(app, IMPORTS, ...clients)).status).toBe(400);
    });

    it('needs its own permission, and a user', async () => {
      const audit: any[] = [];
      const app = await setup({ allow: ['ubiquiti.client.read'], audit });
      expect((await send(app, PREVIEW, doorbell)).status).toBe(403);
      expect((await send(app, IMPORTS, doorbell)).status).toBe(403);
      expect(audit).toMatchObject([{ ok: false, error: 'NotAllowedError' }]);

      const allowed = await setup();
      const service = await send(allowed, IMPORTS, doorbell).set(
        'Authorization',
        mockCredentials.service.header(),
      );
      expect(service.status).toBe(403);
      expect(github.pulls).toEqual([]);
    });

    it('gives 503 when GitHub or the console fails, and 501 without a repo', async () => {
      const wrongToken = await setup({ repo: await catalogRepo({}, 'wrong') });
      const response = await send(wrongToken, IMPORTS, doorbell);
      expect(response.status).toBe(503);
      expect(response.body.error.message).toBe(
        'Could not read the catalog repo. Try again later.',
      );

      const app = await setup();
      const original = github.request.bind(github);
      github.request = async (route, params) => {
        if (route === 'POST /repos/{owner}/{repo}/pulls') {
          throw new Error('Secret reason');
        }
        return original(route, params);
      };
      const failed = await send(app, IMPORTS, doorbell);
      expect(failed.status).toBe(503);
      expect(failed.text).not.toContain('Secret');
      // It works when GitHub does, on the branch that is there already.
      github.request = original;
      expect((await send(app, IMPORTS, doorbell)).body.status).toBe('created');

      const noRepo = await start({ allow, entities: known });
      expect((await send(noRepo, PREVIEW, doorbell)).status).toBe(501);

      const offline = await setup();
      await unifi.close();
      expect((await send(offline, IMPORTS, doorbell)).status).toBe(503);
    });
  });

  describe('associating entities', () => {
    const URL = urlOf('default', 'home', 'associations');
    const SITE_REF = 'resource:default/ubiquiti-site-home-default';
    const SITE = 'ubiquiti.beverts312.io/site';
    const MAC = 'ubiquiti.beverts312.io/client-mac';
    const FILE = 'https://github.example/me/catalog/blob/main/entities/a.yaml';
    const entity = (
      name: string,
      location: string,
      annotations: Record<string, string> = {},
    ): Entity => ({
      ...resource(name),
      metadata: {
        name,
        annotations: {
          'backstage.io/managed-by-location': location,
          ...annotations,
        },
      },
    });
    const siteEntity = (console: string, site: string) =>
      entity(`ubiquiti-site-${console}-${site}`, 'url:unifi', {
        'ubiquiti.beverts312.io/console': console,
        'ubiquiti.beverts312.io/site-reference': site,
      });
    const site = {
      ...siteEntity('home', 'default'),
      spec: { type: 'ubiquiti-site' },
    };
    const tv = entity('tv', `url:${FILE}`);
    const lamp = entity('lamp', `url:${FILE}`);
    const bridge = entity('hue-bridge-home', 'hue:home');
    const elsewhere = entity(
      'elsewhere',
      'url:https://github.example/me/other/blob/main/entities/a.yaml',
    );
    const entities = [site, tv, lamp, bridge, elsewhere];

    const TWO = [
      '# The living room',
      'kind: Resource',
      'metadata:',
      '  name: tv # big',
      'spec: { type: appliance }',
      '---',
      'kind: Resource',
      'metadata:',
      '  name: lamp',
      'spec: { type: appliance }',
      '',
    ].join('\n');
    const listed = (...lines: string[]) =>
      [`site: ${SITE_REF}`, 'entities:', ...lines, ''].join('\n');

    const setup = async (
      options: Parameters<typeof start>[0] & {
        files?: Record<string, string>;
      } = {},
    ) =>
      start({
        allow: ['ubiquiti.entity.associate'],
        entities,
        repo: await catalogRepo({
          'entities/a.yaml': TWO,
          ...options.files,
        }),
        ...options,
      });
    type App = Awaited<ReturnType<typeof start>>;
    const add = (name: string, clientMac?: string) => ({
      entityRef: `resource:default/${name}`,
      action: 'associate',
      ...(clientMac && { clientMac }),
    });
    const remove = (name: string) => ({ ...add(name), action: 'remove' });
    const send = (app: App, ...changes: object[]) =>
      app.post(URL).send({ changes });
    const preview = async (app: App, ...changes: object[]) => {
      const { status, body } = await app
        .post(`${URL}/preview`)
        .send({ changes });
      expect([status, body.error]).toEqual([200, undefined]);
      return body;
    };
    const messagesOf = async (app: App, ...changes: object[]) =>
      (await preview(app, ...changes)).problems.map((p: any) => p.message);
    /** Opens a pull request and merges it, and gives the files after that. */
    const merge = async (app: App, ...changes: object[]) => {
      const { status, body } = await send(app, ...changes);
      expect([body.error?.message, status]).toEqual([undefined, 200]);
      github.merge(Number(body.pullRequestUrl.split('/').pop()));
      return github.filesOn('main');
    };

    it('puts a mixed selection in one pull request, as previewed', async () => {
      const audit: any[] = [];
      const app = await setup({ audit });
      const main = github.refs.get('heads/main');
      const changes = [
        add('tv', MEDIA_PLAYER_MAC),
        add('hue-bridge-home', DOORBELL_MAC),
        add('elsewhere'),
      ];
      const {
        files,
        entities: where,
        problems,
      } = await preview(app, ...changes);
      expect(problems).toEqual([]);
      expect(
        where.map((e: any) => [e.entityRef, e.recordedIn, e.path]),
      ).toEqual([
        ['resource:default/tv', 'entity-file', 'entities/a.yaml'],
        ['resource:default/hue-bridge-home', 'associations-file', ASSOCIATIONS],
        ['resource:default/elsewhere', 'associations-file', ASSOCIATIONS],
      ]);
      // Only what changes, and one line around it.
      expect(files).toEqual([
        {
          path: 'entities/a.yaml',
          diff: [
            '--- a/entities/a.yaml',
            '+++ b/entities/a.yaml',
            '@@ -4,2 +4,5 @@',
            '   name: tv # big',
            '+  annotations:',
            `+    ${SITE}: ${SITE_REF}`,
            `+    ${MAC}: ${MEDIA_PLAYER_MAC}`,
            ' spec: { type: appliance }',
            '',
          ].join('\n'),
        },
        {
          path: ASSOCIATIONS,
          diff: [
            '--- /dev/null',
            `+++ b/${ASSOCIATIONS}`,
            '@@ -0,0 +1,5 @@',
            `+site: ${SITE_REF}`,
            '+entities:',
            '+  - ref: resource:default/hue-bridge-home',
            `+    clientMac: '${DOORBELL_MAC}'`,
            '+  - ref: resource:default/elsewhere',
            '',
          ].join('\n'),
        },
      ]);
      expect(github.pulls).toEqual([]);

      const { status, body } = await send(app, ...changes);
      expect([status, body]).toEqual([
        200,
        {
          status: 'created',
          pullRequestUrl: 'https://github.com/me/catalog/pull/100',
        },
      ]);
      expect(github.refs.get('heads/main')).toBe(main);
      const [pull] = github.pulls;
      expect(pull.title).toBe(
        'Associate 3 entities with UniFi site home-default',
      );
      expect(pull.body).toContain('`user:default/mock`');
      expect(pull.body).toContain(
        `- Associates \`resource:default/tv\` as the client \`${MEDIA_PLAYER_MAC}\`, in \`entities/a.yaml\``,
      );
      expect(github.filesOn(pull.head)).toEqual({
        'entities/a.yaml': TWO.replace(
          '# big\n',
          `# big\n  annotations:\n    ${SITE}: ${SITE_REF}\n    ${MAC}: ${MEDIA_PLAYER_MAC}\n`,
        ),
        [ASSOCIATIONS]: listed(
          '  - ref: resource:default/hue-bridge-home',
          `    clientMac: '${DOORBELL_MAC}'`,
          '  - ref: resource:default/elsewhere',
        ),
      });
      expect(audit).toEqual([
        expect.objectContaining({
          eventId: 'entity-associate',
          ok: true,
          console: 'home',
          site: 'default',
          changes,
          ...body,
        }),
      ]);
    });

    it('can undo it, back to the same files', async () => {
      const content = listed('  - ref: resource:default/nas # closet');
      const files = { [ASSOCIATIONS]: content };
      const app = await setup({ files });
      const before = github.filesOn('main');
      await merge(
        app,
        add('tv', MEDIA_PLAYER_MAC),
        add('lamp'),
        add('hue-bridge-home', DOORBELL_MAC),
      );
      // The mock catalog still has the entities as they were.
      const after = await merge(
        app,
        remove('tv'),
        remove('lamp'),
        remove('hue-bridge-home'),
      );
      expect(after).toEqual(before);
      expect(github.pulls[1].title).toBe(
        'Remove 3 entities from UniFi site home-default',
      );
      // `nas` is not in the catalog any more.
      expect((await merge(app, remove('nas')))[ASSOCIATIONS]).toBe(
        `site: ${SITE_REF}\nentities: []\n`,
      );
    });

    it('links an entity that is in the site already', async () => {
      const app = await setup();
      await merge(app, add('tv'), add('hue-bridge-home'));
      expect(await messagesOf(app, add('tv'), add('hue-bridge-home'))).toEqual(
        Array(2).fill('This entity is already in this site'),
      );
      const files = await merge(
        app,
        add('tv', MEDIA_PLAYER_MAC),
        add('hue-bridge-home', DOORBELL_MAC),
      );
      expect(files['entities/a.yaml']).toContain(MEDIA_PLAYER_MAC);
      expect(files[ASSOCIATIONS]).toContain(DOORBELL_MAC);
      expect(await messagesOf(app, add('tv', MEDIA_PLAYER_MAC))).toEqual([
        'This entity is already in this site',
      ]);
    });

    it('refuses an entity that is in another site', async () => {
      const cabin = 'resource:default/ubiquiti-site-home-cabin01';
      const app = await setup({
        entities: [...entities, entity('sauna', 'x:y', { [SITE]: cabin })],
        files: {
          'entities/a.yaml': TWO.replace(
            'name: lamp',
            `name: lamp\n  annotations: { ${SITE}: ubiquiti-site-home-cabin01 }`,
          ),
          'ubiquiti-associations/home-cabin01.yaml': `site: ${cabin}\nentities: [{ ref: resource:elsewhere }]`,
        },
      });
      const message = `This entity is in another site, ${cabin}. Remove it from there first`;
      expect(
        await messagesOf(app, add('lamp'), add('elsewhere'), add('sauna')),
      ).toEqual([message, message, message]);
      expect(await messagesOf(app, remove('lamp'))).toEqual([
        'This entity is not in this site',
      ]);
    });

    it('refuses to remove what is said in a file it can not change', async () => {
      const app = await setup({
        entities: [
          site,
          entity('elsewhere', 'url:https://git.example/x.yaml', {
            [SITE]: SITE_REF,
            [MAC]: MEDIA_PLAYER_MAC,
          }),
        ],
      });
      expect(await messagesOf(app, remove('elsewhere'))).toEqual([
        expect.stringContaining('there: url:https://git.example/x.yaml'),
      ]);
      expect(await messagesOf(app, add('elsewhere', DOORBELL_MAC))).toEqual([
        expect.stringContaining('says itself that it is another client'),
      ]);
    });

    it('refuses a client that something else is linked to', async () => {
      const app = await setup({
        entities: [...entities, resource('x', HUE_BRIDGE_MAC)],
        hidden: ['x'],
        files: {
          'entities/b.yaml': `kind: Resource\nmetadata: { name: b, annotations: { ${MAC}: '${MEDIA_PLAYER_MAC}' } }`,
          [ASSOCIATIONS]: listed(
            '  - ref: resource:default/nas',
            `    clientMac: '${DOORBELL_MAC}'`,
          ),
        },
      });
      const taken = 'This client is already linked to another entity';
      expect(
        (
          await preview(
            app,
            add('tv', MEDIA_PLAYER_MAC),
            add('lamp', DOORBELL_MAC),
            add('elsewhere', HUE_BRIDGE_MAC),
          )
        ).problems,
      ).toEqual(
        ['tv', 'lamp', 'elsewhere'].map(name => ({
          entityRef: `resource:default/${name}`,
          field: 'clientMac',
          message: taken,
        })),
      );
      expect(
        await messagesOf(
          app,
          add('tv', '00:00:5e:00:53:99'),
          add('lamp', '00:00:5e:00:53:99'),
          { ...remove('nas'), clientMac: DOORBELL_MAC },
        ),
      ).toEqual([
        'This client is not connected any more',
        'This client is listed twice',
        'A client is only for associating an entity',
      ]);
      // One can take over from another.
      const files = await merge(app, remove('nas'), add('tv', DOORBELL_MAC));
      expect(files['entities/a.yaml']).toContain(DOORBELL_MAC);
      expect(files[ASSOCIATIONS]).not.toContain(DOORBELL_MAC);
    });

    it('only takes entities that the caller can read', async () => {
      const app = await setup({ hidden: ['tv'] });
      const notFound =
        'This entity is not in the catalog, or you are not allowed to see it';
      expect(await messagesOf(app, add('tv'), add('nope'))).toEqual([
        notFound,
        notFound,
      ]);
      expect(await messagesOf(app, remove('tv'), remove('nope'))).toEqual([
        notFound,
        'This entity is not in this site',
      ]);
      const refused = await send(app, add('lamp'), add('tv'));
      expect(refused.status).toBe(400);
      expect(refused.body.error.message).toBe(
        `resource:default/tv: ${notFound}`,
      );
      expect(github.pulls).toEqual([]);
    });

    it('refuses sites, devices, bad refs and duplicates', async () => {
      const app = await setup({
        entities: [
          ...entities,
          {
            ...siteEntity('home', 'default'),
            metadata: {
              name: SWITCH,
              annotations: {
                ...siteEntity('home', 'default').metadata.annotations,
                'ubiquiti.beverts312.io/device-mac': '00:00:5e:00:53:02',
              },
            },
          },
        ],
      });
      expect(
        await messagesOf(
          app,
          add('ubiquiti-site-home-default'),
          add(SWITCH),
          { entityRef: 'tv', action: 'associate' },
          add('tv'),
          { entityRef: 'Resource:TV', action: 'remove' },
        ),
      ).toEqual([
        expect.stringContaining("UniFi sites and devices can't be associated"),
        expect.stringContaining("UniFi sites and devices can't be associated"),
        'This is not an entity ref, such as resource:default/tv',
        'This entity is listed twice',
      ]);
    });

    it('uses the associations file when the entity is not in its file', async () => {
      const app = await setup({
        entities: [
          site,
          entity('moved', `url:${FILE}`),
          entity('branch', `url:${FILE.replace('/main/', '/next/')}`),
          entity('tv', `url:${FILE.replace('me/catalog', 'Me/Catalog')}`),
        ],
      });
      const { entities: where } = await preview(
        app,
        add('moved'),
        add('branch'),
        add('tv'),
      );
      expect(where.map((e: any) => e.recordedIn)).toEqual([
        'associations-file',
        'associations-file',
        'entity-file',
      ]);
    });

    it('leaves an associations file that is not valid', async () => {
      const app = await setup({
        files: { [ASSOCIATIONS]: 'site: resource:default/other\nentities: []' },
      });
      const invalid = expect.stringContaining(
        `${ASSOCIATIONS} is not valid: site: must be`,
      );
      expect(await messagesOf(app, add('tv'), add('elsewhere'))).toEqual([
        invalid,
      ]);
      expect(await messagesOf(app, remove('hue-bridge-home'))).toEqual([
        invalid,
      ]);
    });

    it('opens one pull request when sent twice, or by two at once', async () => {
      const app = await setup({
        files: { [ASSOCIATIONS]: listed('  - ref: resource:default/nas') },
      });
      const changes = [add('tv', MEDIA_PLAYER_MAC), add('hue-bridge-home')];
      const results = await Promise.all([
        send(app, ...changes),
        send(app, ...[...changes].reverse()),
      ]);
      expect(results.map(r => r.body.status).sort()).toEqual([
        'already-open',
        'created',
      ]);
      expect(github.pulls).toHaveLength(1);

      const url = expect.stringContaining('/me/catalog/pull/100');
      expect(
        await messagesOf(
          app,
          add('tv'),
          add('hue-bridge-home', DOORBELL_MAC),
          add('lamp', MEDIA_PLAYER_MAC),
        ),
      ).toEqual([url, url, url]);
      // That one also has this in its file, but doesn't change it.
      expect(await messagesOf(app, remove('nas'))).toEqual([]);

      github.pulls[0].state = 'closed';
      expect((await send(app, ...changes)).body.status).toBe('created');
    });

    it('needs the permission, a user, a known site and a repo', async () => {
      const other = await setup({ allow: ['ubiquiti.client.import'] });
      expect((await send(other, add('tv'))).status).toBe(403);
      expect(
        (await other.post(`${URL}/preview`).send({ changes: [add('tv')] }))
          .status,
      ).toBe(403);

      const app = await setup();
      const service = await send(app, add('tv')).set(
        'Authorization',
        mockCredentials.service.header(),
      );
      expect(service.status).toBe(403);
      for (const name of ['nope', '..%2F..%2Fx']) {
        const unknown = await app
          .post(urlOf(name, 'home', 'associations'))
          .send({ changes: [add('tv')] });
        expect(unknown.status).toBe(404);
      }
      expect(github.pulls).toEqual([]);

      const noRepo = await start({
        allow: ['ubiquiti.entity.associate'],
        entities,
      });
      expect((await send(noRepo, add('tv'))).status).toBe(501);
    });

    it('only needs the console to link a client', async () => {
      const app = await setup();
      await unifi.close();
      expect((await send(app, add('tv', DOORBELL_MAC))).status).toBe(503);
      expect((await send(app, add('tv'))).status).toBe(200);
    });
  });
});
