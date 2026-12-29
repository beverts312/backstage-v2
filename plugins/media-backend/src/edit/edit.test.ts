import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import {
  FakeGithub,
  RunningFakeGithub,
} from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import {
  createMediaStoresService,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import request from 'supertest';
import { parse } from 'yaml';
import mediaPlugin from '../index';

const SCANNED = `# Shot by Jane.
apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata:
  name: clip
  title: Clip
  annotations:
    media.beverts312.io/scan: nas/clip
    acme.example/keep: 'yes'
spec:
  type: video
  owner: studio
  access:
    editors: [user:jane, 'user:default/sam'] # for the summer
  files:
    - role: original
      path: clip.mov # relative
      mimeType: video/quicktime
`;
/** Someone's own, which leaves out what the scan's defaults say. */
const OWN = `apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata:
  description: |
    Two lines
    of text
`;
const IN_REPO = `kind: Group
metadata: { name: studio }
---
apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata:
  name: beach
  tags: [drone]
spec:
  type: image
  owner: group:default/studio
  files: [{ role: original, store: archive, path: b.jpg, mimeType: image/jpeg }]
`;

const asset = (name: string, location: string): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: {
    name,
    namespace: 'default',
    annotations: { 'backstage.io/managed-by-location': location },
  },
  spec: { type: 'video', owner: 'group:default/studio', files: [] },
});
const REPO = 'https://github.example/me/catalog';
const entities: Entity[] = [
  asset('clip', 'media-ingest:nas/clip/asset.yaml'),
  asset('own', 'media-ingest:nas/own.asset.yaml'),
  asset('kept', 'media-ingest:kept/x/asset.yaml'),
  asset('read-only', 'media-ingest:ro/x/asset.yaml'),
  asset('no-yaml', 'media-ingest:ro/x'),
  asset('beach', `url:${REPO}/tree/main/media/a%20b/beach.yaml`),
  asset('outside', `url:${REPO}/blob/main/secret/x.yaml`),
  asset('sneaky', `url:${REPO}/blob/main/media/../secret/x.yaml`),
  asset('elsewhere', 'url:https://git.example/x/blob/main/media/x.yaml'),
  {
    apiVersion: 'v1',
    kind: 'Group',
    metadata: { name: 'studio' },
    spec: {},
    relations: [{ type: 'hasMember', targetRef: 'user:default/jane' }],
  },
  { apiVersion: 'v1', kind: 'Group', metadata: { name: 'empty' }, spec: {} },
  { apiVersion: 'v1', kind: 'User', metadata: { name: 'jane' }, spec: {} },
];

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

async function start(
  options: { role?: 'reader' | 'editor' | 'admin'; config?: object } = {},
) {
  const { role = 'admin' } = options;
  const github = new FakeGithub({
    'media/a b/beach.yaml': IN_REPO,
    'secret/x.yaml': IN_REPO,
  });
  const server: RunningFakeGithub = await github.listen();
  cleanup.push(() => server.close());
  const scan = (id: string, writeTo?: object) => ({
    id,
    store: 'archive',
    layout: 'folder',
    defaults: {
      owner: 'studio',
      system: 'summer',
      access: { readers: ['user:jane'] },
    },
    ...(writeTo && { writeTo }),
  });
  const data = {
    integrations: {
      github: [
        {
          host: 'github.example',
          apiBaseUrl: server.url,
          token: 'fake-token',
        },
      ],
    },
    s3: { buckets: [{ name: 'acme-media' }, { name: 'acme-yaml' }] },
    media: {
      catalogRepo: { url: `${REPO}.git` },
      stores: [
        { name: 'archive', type: 's3', bucket: 'acme-media' },
        { name: 'yaml', type: 's3', bucket: 'acme-yaml' },
      ],
      ingest: [
        scan('nas', { type: 'sidecar' }),
        scan('kept', { type: 'store', store: 'yaml', path: 'x' }),
        scan('ro'),
      ],
      ...options.config,
    },
  };
  const config = new ConfigReader(data);
  const stores = createMediaStoresService({
    config,
    s3: createInMemoryS3Service({ config }),
    gcs: createInMemoryGcsService({ config }),
  });
  const put = async (path: string, text: string, store = 'archive') =>
    (await stores.store(store)).put(path, Buffer.from(text), {
      contentType: 'application/yaml',
    });
  const text = async (path: string, store = 'archive') => {
    const chunks: Buffer[] = [];
    for await (const chunk of await (await stores.store(store)).read(path)) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString();
  };
  await put('clip/asset.yaml', SCANNED);
  await put('own.asset.yaml', OWN);
  await put(
    'x/asset.yaml',
    SCANNED.replace('name: clip', 'name: kept'),
    'yaml',
  );
  await put('x/asset.yaml', 'not this one');

  const audit: any[] = [];
  const refreshed: string[] = [];
  const events = { publish: jest.fn(async () => {}), subscribe: jest.fn() };
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);
  const catalog = Object.assign(catalogServiceMock({ entities }), {
    refreshEntity: async (ref: any) => {
      refreshed.push(ref);
    },
  });
  const backend = await startTestBackend({
    features: [
      mediaPlugin,
      logger.factory,
      mockServices.rootConfig.factory({ data }),
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      mockServices.permissions.mock({
        authorize: async (requests: any[]) =>
          requests.map(({ permission }) => ({
            result:
              role === 'admin' ||
              (role === 'editor' && permission.name === 'media.asset.update')
                ? AuthorizeResult.ALLOW
                : AuthorizeResult.DENY,
          })) as any,
      }).factory,
      mockServices.auditor.mock({
        createEvent: async (event: any) => ({
          success: async (more: any) => {
            audit.push({ id: event.eventId, ...event.meta, ...more?.meta });
          },
          fail: async ({ error }: any) => {
            audit.push({ id: event.eventId, ...event.meta, error: error.name });
          },
        }),
      }).factory,
      createServiceFactory({
        service: catalogServiceRef,
        deps: {},
        factory: () => catalog as any,
      }),
      createServiceFactory({
        service: eventsServiceRef,
        deps: {},
        factory: () => events as any,
      }),
      createServiceFactory({
        service: mediaStoresServiceRef,
        deps: {},
        factory: () => stores,
      }),
      createServiceFactory({
        service: temporalClientServiceRef,
        deps: {},
        factory: () => ({} as any),
      }),
    ],
  });
  cleanup.push(() => backend.stop());
  const auth = mockCredentials.user.header();
  const url = (name: string) => `/api/media/details/default/${name}`;
  const get = (name: string) =>
    request(backend.server).get(url(name)).set('Authorization', auth);
  const send = (name: string, version: unknown, change: unknown) =>
    request(backend.server)
      .put(url(name))
      .set('Authorization', auth)
      .send({ version, change } as object);
  /** With the version of now. */
  const save = async (name: string, change: unknown) =>
    send(name, (await get(name)).body.version, change);
  return {
    ...{ server: backend.server, get, send, save, put, text, stores },
    ...{ github, audit, events, logger, refreshed, url },
  };
}

const details = { title: 'Clip', tags: [] };

describe('/details', () => {
  it('gives what the YAML says, with refs in full', async () => {
    const { get } = await start();
    expect((await get('clip')).body).toEqual({
      isEditable: true,
      version: expect.stringMatching(/^[0-9a-f]{64}$/),
      canShare: true,
      source: 'archive: clip/asset.yaml',
      details: { title: 'Clip', tags: [] },
      sharing: {
        owner: 'group:default/studio',
        access: { editors: ['user:default/jane', 'user:default/sam'] },
      },
    });
    // What it leaves out comes from the scan.
    expect((await get('own')).body).toMatchObject({
      details: {
        description: 'Two lines\nof text',
        system: 'system:default/summer',
      },
      sharing: {
        owner: 'group:default/studio',
        access: { readers: ['user:default/jane'] },
      },
    });
    expect((await get('kept')).body).toMatchObject({
      isEditable: true,
      source: 'yaml: x/asset.yaml',
    });
    expect((await get('beach')).body).toMatchObject({
      isEditable: true,
      source: 'me/catalog: media/a b/beach.yaml',
      url: `${REPO}/blob/main/media/a%20b/beach.yaml`,
      details: { tags: ['drone'] },
    });
  });

  it('changes only what is different in a sidecar, and tells the scan', async () => {
    const { save, text, audit, events, stores } = await start();
    const { status, body } = await save('clip', {
      details: {
        title: ' Beach clip ',
        description: '',
        tags: ['a', 'b', 'a'],
        system: 'summer',
      },
      sharing: {
        owner: 'studio',
        access: { editors: ['user:default/jane', 'user:default/kim'] },
      },
    });
    expect(status).toBe(200);
    expect(body).toEqual({ changed: ['title', 'tags', 'system', 'access'] });
    const written = await text('clip/asset.yaml');
    expect(written).toBe(
      SCANNED.replace('title: Clip', 'title: Beach clip')
        .replace(
          "    acme.example/keep: 'yes'\n",
          "    acme.example/keep: 'yes'\n  tags:\n    - a\n    - b\n",
        )
        .replace(
          "[user:jane, 'user:default/sam']",
          "[ user:jane, 'user:default/kim' ]",
        )
        .concat('  system: system:default/summer\n'),
    );
    const { etag } = (await (
      await stores.store('archive')
    ).head('clip/asset.yaml'))!;
    expect(events.publish).toHaveBeenCalledWith({
      topic: 'media.yaml-changed',
      eventPayload: {
        scanId: 'nas',
        store: 'archive',
        path: 'clip/asset.yaml',
        etag,
      },
    });
    // Which fields, but not what is in them.
    expect(audit).toEqual([
      {
        id: 'asset-update',
        asset: 'mediaasset:default/clip',
        changed: ['title', 'tags', 'system', 'access'],
      },
    ]);
  });

  it('writes nothing if nothing is different', async () => {
    const { get, save, text, events } = await start();
    for (const name of ['clip', 'own']) {
      const { body } = await get(name);
      const { details: d, sharing } = body;
      expect((await save(name, { details: d, sharing })).body).toEqual({
        changed: [],
      });
    }
    expect(await text('own.asset.yaml')).toBe(OWN);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('takes out what is left empty', async () => {
    const { save, text } = await start();
    await save('clip', {
      details: { tags: [] },
      sharing: { owner: 'group:default/studio' },
    });
    const { metadata, spec } = parse(await text('clip/asset.yaml'));
    expect(metadata).not.toHaveProperty('title');
    expect(spec).not.toHaveProperty('access');
    expect(spec.owner).toBe('studio');
  });

  it('refuses to leave out what would then come from the scan', async () => {
    const { save, text } = await start();
    const { status, body } = await save('own', {
      sharing: { owner: 'studio' },
    });
    expect(status).toBe(400);
    expect(body.error.message).toMatch(/access can't be left out/);
    expect(await text('own.asset.yaml')).toBe(OWN);

    // Adding to it writes all of it, so that nobody gets more than before.
    const access = { readers: ['user:default/jane'], admins: ['user:jane'] };
    expect(
      (await save('own', { sharing: { owner: 'studio', access } })).status,
    ).toBe(200);
    expect(parse(await text('own.asset.yaml')).spec).toEqual({
      access: { readers: ['user:default/jane'], admins: ['user:default/jane'] },
    });
  });

  it('writes to the store for YAML, not beside the files', async () => {
    const { save, text } = await start();
    await save('kept', { details: { title: 'New', tags: [] } });
    expect(await text('x/asset.yaml', 'yaml')).toMatch('title: New');
    expect(await text('x/asset.yaml')).toBe('not this one');
  });

  it('commits to the repo, and has the catalog read it', async () => {
    const { save, github, audit, refreshed } = await start();
    const { body } = await save('beach', {
      details: { title: 'Beach', tags: ['drone'] },
    });
    expect(body).toEqual({
      changed: ['title'],
      commitUrl: expect.stringMatching(/^http/),
    });
    expect(github.filesOn('main')['media/a b/beach.yaml']).toContain(
      '  tags: [ drone ]\n  title: Beach\n',
    );
    expect(github.filesOn('main')['secret/x.yaml']).toBe(IN_REPO);
    const { message } = github.commits.get(github.refs.get('heads/main')!)!;
    expect(message).toBe(
      'chore(media): change beach\n\nBy user:default/mock in Backstage.',
    );
    expect(refreshed).toEqual(['mediaasset:default/beach']);
    expect(audit).toMatchObject([
      { changed: ['title'], commitUrl: body.commitUrl },
    ]);
  });

  it('says where to change what it cannot write to', async () => {
    const { get, send, github } = await start();
    const info = async (name: string) => (await get(name)).body;
    expect(await info('read-only')).toEqual({
      isEditable: false,
      source: 'archive: x/asset.yaml',
    });
    expect(await info('no-yaml')).toEqual({
      isEditable: false,
      source: 'archive: x/asset.yaml',
      problem: expect.stringMatching(/isn't there yet/),
    });
    expect(await info('elsewhere')).toEqual({
      isEditable: false,
      source: 'https://git.example/x/blob/main/media/x.yaml',
      url: 'https://git.example/x/blob/main/media/x.yaml',
    });
    for (const name of ['outside', 'sneaky', 'read-only']) {
      expect(await info(name)).toMatchObject({ isEditable: false });
      expect((await send(name, 'x', { details })).status).toBe(400);
    }
    expect(github.filesOn('main')['secret/x.yaml']).toBe(IN_REPO);
  });

  it('says what is wrong with YAML that has a mistake', async () => {
    const { get, put } = await start();
    await put('clip/asset.yaml', 'secret: "x\n');
    expect((await get('clip')).body).toEqual({
      isEditable: false,
      source: 'archive: clip/asset.yaml',
      problem: 'It has a mistake. Not valid YAML: MISSING_CHAR',
    });
    await put('clip/asset.yaml', SCANNED.replace('owner: studio', 'owner: 1'));
    expect((await get('clip')).body.problem).toMatch(/sharing\.owner/);
  });

  it('gives editors the details, but not the owner and access', async () => {
    const { get, save, text, audit } = await start({ role: 'editor' });
    expect((await get('clip')).body.canShare).toBe(false);
    const sharing = { owner: 'user:default/jane' };
    expect((await save('clip', { details, sharing })).status).toBe(403);
    expect(await text('clip/asset.yaml')).toBe(SCANNED);
    expect(audit).toEqual([
      {
        id: 'asset-update',
        asset: 'mediaasset:default/clip',
        error: 'NotAllowedError',
      },
    ]);
    expect(
      (await save('clip', { details: { ...details, title: 'New' } })).status,
    ).toBe(200);
  });

  it('refuses readers, those who are not signed in, and unknown assets', async () => {
    const { get, send, server, url } = await start({ role: 'reader' });
    expect((await get('clip')).status).toBe(403);
    expect((await send('clip', 'x', { details })).status).toBe(403);
    expect((await get('none')).status).toBe(404);
    expect((await send('none', 'x', { details })).status).toBe(404);
    expect((await get('..%2Fclip')).status).toBe(404);
    expect((await request(server).get(url('clip'))).status).toBe(401);
  });

  it.each([
    ['group:default/empty', undefined, 400],
    ['group:default/none', undefined, 400],
    ['group:default/none', ['group:default/empty'], 400],
    ['group:default/none', ['user:default/jane'], 200],
    ['user:default/jane', undefined, 200],
  ])('with owner %s and admins %s gives %s', async (owner, admins, status) => {
    const { save } = await start();
    const response = await save('clip', {
      sharing: { owner, ...(admins && { access: { admins } }) },
    });
    expect([
      response.status,
      /Nobody could manage/.test(response.body.error?.message),
    ]).toEqual([status, status === 400]);
  });

  it('does not lose the change of someone else', async () => {
    const { get, send, put, text, github, save } = await start();
    const { version } = (await get('clip')).body;
    const theirs = SCANNED.replace('title: Clip', 'title: Theirs');
    await put('clip/asset.yaml', theirs);
    const response = await send('clip', version, { details });
    expect(response.status).toBe(409);
    expect(await text('clip/asset.yaml')).toBe(theirs);

    const old = (await get('beach')).body.version;
    await save('beach', { details: { title: 'Theirs', tags: [] } });
    expect((await send('beach', old, { details })).status).toBe(409);
    expect(github.filesOn('main')['media/a b/beach.yaml']).toMatch('Theirs');
  });

  it('keeps files that a scan adds at the same moment', async () => {
    const { get, send, put, text, stores } = await start();
    const { version } = (await get('clip')).body;
    const store = await stores.store('archive');
    const file = '    - { role: proxy, path: p.mp4, mimeType: video/mp4 }\n';
    const write = store.put.bind(store);
    const spy = jest
      .spyOn(Object.getPrototypeOf(store), 'put')
      .mockImplementationOnce(async (...args: any) => {
        await put('clip/asset.yaml', SCANNED + file);
        return (write as any)(...args);
      });
    const response = await send('clip', version, {
      details: { title: 'Mine', tags: [] },
    });
    spy.mockRestore();
    expect(response.status).toBe(200);
    const written = parse(await text('clip/asset.yaml'));
    expect(written.metadata.title).toBe('Mine');
    expect(written.spec.files).toHaveLength(2);
  });

  it('refuses YAML that is now about another asset, or is gone', async () => {
    const { get, put } = await start();
    await put('clip/asset.yaml', SCANNED.replace('name: clip', 'name: other'));
    expect((await get('clip')).status).toBe(409);
  });

  it.each([
    [{ version: 1, change: {} }],
    [{ version: 'x' }],
    [{ version: 'x', change: { details: { tags: ['No Way'] } } }],
    [{ version: 'x', change: { details: { tags: [] }, files: [] } }],
    [
      {
        version: 'x',
        change: { sharing: { owner: 'x', access: { readers: [] } } },
      },
    ],
    [
      {
        version: 'x',
        change: { sharing: { owner: 'x', access: { admins: ['jane'] } } },
      },
    ],
  ])('refuses %j', async ({ version, change }: any) => {
    const { send } = await start();
    expect((await send('clip', version, change)).status).toBe(400);
  });

  it('does not say why a store or GitHub failed', async () => {
    const { get, logger, github } = await start();
    github.request = async () => {
      throw new Error('token abc is wrong');
    };
    const { status, body } = await get('beach');
    expect(status).toBe(503);
    expect(JSON.stringify(body)).not.toMatch('abc');
    expect(logger.error).toHaveBeenCalled();
  });

  it('does not start with a bad repo', async () => {
    await expect(
      start({ config: { catalogRepo: { url: 'https://github.example/me' } } }),
    ).rejects.toThrow(/media\.catalogRepo\.url: must be a repo/);
  });
});
