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
import request from 'supertest';
import { parse } from 'yaml';
import mediaPlugin from '../index';

const CLIP = `# Shot by Jane.
apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata:
  name: clip
  title: Clip
  annotations:
    acme.example/keep: 'yes'
spec:
  type: video
  owner: studio
  access:
    editors: [user:jane, 'user:default/sam'] # for the summer
  files:
    - role: original
      store: archive
      path: clip.mov
      mimeType: video/quicktime
`;
const CLIP_PATH = 'media/clip.yaml';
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
  asset('clip', `url:${REPO}/blob/main/media/clip.yaml`),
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
    [CLIP_PATH]: CLIP,
    'secret/x.yaml': IN_REPO,
  });
  const server: RunningFakeGithub = await github.listen();
  cleanup.push(() => server.close());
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
    media: {
      catalogRepo: { url: `${REPO}.git` },
      ...options.config,
    },
  };
  const config = new ConfigReader(data);
  const stores = createMediaStoresService({
    config,
    s3: createInMemoryS3Service({ config }),
    gcs: createInMemoryGcsService({ config }),
  });
  const text = (path: string) => github.filesOn('main')[path];
  /** As someone else, with a commit. */
  const put = (path: string, content: string) => {
    const tree = github.putTree(
      new Map(Object.entries({ ...github.filesOn('main'), [path]: content })),
    );
    const parent = github.refs.get('heads/main')!;
    github.refs.set('heads/main', github.putCommit(tree, [parent], 'theirs'));
  };

  const audit: any[] = [];
  const refreshed: string[] = [];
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
        service: mediaStoresServiceRef,
        deps: {},
        factory: () => stores,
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
    ...{ server: backend.server, get, send, save, put, text },
    ...{ github, audit, logger, refreshed, url },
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
      source: 'me/catalog: media/clip.yaml',
      url: `${REPO}/blob/main/media/clip.yaml`,
      details: { title: 'Clip', tags: [] },
      relatedTo: [],
      sharing: {
        owner: 'group:default/studio',
        access: { editors: ['user:default/jane', 'user:default/sam'] },
      },
    });
    expect((await get('beach')).body).toMatchObject({
      isEditable: true,
      source: 'me/catalog: media/a b/beach.yaml',
      url: `${REPO}/blob/main/media/a%20b/beach.yaml`,
      details: { tags: ['drone'] },
    });
  });

  it('changes only what is different', async () => {
    const { save, text, audit } = await start();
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
    expect(body).toEqual({
      changed: ['title', 'tags', 'system', 'access'],
      commitUrl: expect.stringMatching(/^http/),
    });
    const written = text(CLIP_PATH);
    expect(written).toBe(
      CLIP.replace('title: Clip', 'title: Beach clip')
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
    // Which fields, but not what is in them.
    expect(audit).toEqual([
      {
        id: 'asset-update',
        asset: 'mediaasset:default/clip',
        changed: ['title', 'tags', 'system', 'access'],
        commitUrl: body.commitUrl,
      },
    ]);
  });

  it('lets editors relate it to other entities, and leaves out the rest', async () => {
    const { get, save, put, text, audit } = await start({ role: 'editor' });
    put(CLIP_PATH, `${CLIP}  relatedTo: ['Place:house', user:jane]\n`);
    expect((await get('clip')).body.relatedTo).toEqual([
      'place:default/house',
      'user:default/jane',
    ]);
    const cabin = 'place:default/cabin';
    const { body } = await save('clip', {
      relatedTo: ['place:default/house', cabin, cabin],
    });
    expect(body.changed).toEqual(['relatedTo']);
    expect(audit).toMatchObject([{ changed: ['relatedTo'] }]);
    const { metadata, spec } = parse(text(CLIP_PATH));
    // The one that stays is written as it was.
    expect(spec.relatedTo).toEqual(['Place:house', cabin]);
    expect(metadata.title).toBe('Clip');

    // Without it, it stays.
    await save('clip', { details: { title: 'New', tags: [] } });
    expect(parse(text(CLIP_PATH)).spec.relatedTo).toHaveLength(2);
    await save('clip', { relatedTo: [] });
    expect(parse(text(CLIP_PATH)).spec).not.toHaveProperty('relatedTo');
  });

  it('lets editors set, correct and take out a location', async () => {
    const { get, save, text, audit } = await start({ role: 'editor' });
    const specOf = () => parse(text(CLIP_PATH)).spec;
    expect((await get('clip')).body).not.toHaveProperty('location');
    for (const location of [
      { latitude: 0, longitude: -104.9903 },
      { latitude: 39.7392, longitude: -104.9903 },
    ]) {
      const { status, body } = await save('clip', { location });
      expect([status, body.changed]).toEqual([200, ['location']]);
      expect(specOf().location).toEqual(location);
      expect((await get('clip')).body.location).toEqual(location);
      expect((await save('clip', { location })).body).toEqual({ changed: [] });
    }
    // Which field, but not where it is.
    expect(audit[0]).toMatchObject({ changed: ['location'] });
    expect(JSON.stringify(audit)).not.toMatch('104');

    // Without it, it stays.
    await save('clip', { details: { title: 'New', tags: [] } });
    expect(specOf()).toHaveProperty('location');
    await save('clip', { location: null });
    expect(specOf()).not.toHaveProperty('location');
    expect(text(CLIP_PATH)).toMatch('# for the summer');
  });

  it('takes only a change to the location by hand for a conflict', async () => {
    const { get, send, put } = await start();
    const byHand = '  location: { latitude: 1, longitude: 2 }\n';
    const fromFile =
      '  metadata: { location: { latitude: 3, longitude: 4 } }\n';
    const { version } = (await get('clip')).body;
    put(CLIP_PATH, CLIP + byHand);
    const change = { location: { latitude: 5, longitude: 6 } };
    expect((await send('clip', version, change)).status).toBe(409);
    put(CLIP_PATH, CLIP + fromFile);
    expect((await get('clip')).body).not.toHaveProperty('location');
    expect((await send('clip', version, change)).status).toBe(200);
  });

  it('writes nothing if nothing is different', async () => {
    const { get, save, github } = await start();
    const before = github.refs.get('heads/main');
    const { details: d, sharing } = (await get('clip')).body;
    expect((await save('clip', { details: d, sharing })).body).toEqual({
      changed: [],
    });
    expect(github.refs.get('heads/main')).toBe(before);
  });

  it('takes out what is left empty', async () => {
    const { save, text } = await start();
    await save('clip', {
      details: { tags: [] },
      sharing: { owner: 'group:default/studio' },
    });
    const { metadata, spec } = parse(text(CLIP_PATH));
    expect(metadata).not.toHaveProperty('title');
    expect(spec).not.toHaveProperty('access');
    expect(spec.owner).toBe('studio');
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
    expect(await info('elsewhere')).toEqual({
      isEditable: false,
      source: 'https://git.example/x/blob/main/media/x.yaml',
      url: 'https://git.example/x/blob/main/media/x.yaml',
    });
    for (const name of ['outside', 'sneaky', 'elsewhere']) {
      expect(await info(name)).toMatchObject({ isEditable: false });
      expect((await send(name, 'x', { details })).status).toBe(400);
    }
    expect(github.filesOn('main')['secret/x.yaml']).toBe(IN_REPO);
  });

  it('says what is wrong with YAML that has a mistake', async () => {
    const { get, put } = await start();
    put(CLIP_PATH, 'secret: "x\n');
    expect((await get('clip')).body).toEqual({
      isEditable: false,
      source: 'me/catalog: media/clip.yaml',
      url: `${REPO}/blob/main/media/clip.yaml`,
      problem: 'It has a mistake. Not valid YAML: MISSING_CHAR',
    });
    put(CLIP_PATH, CLIP.replace('owner: studio', 'owner: 1'));
    expect((await get('clip')).body.problem).toMatch(/sharing\.owner/);
  });

  it('gives editors the details, but not the owner and access', async () => {
    const { get, save, text, audit } = await start({ role: 'editor' });
    expect((await get('clip')).body.canShare).toBe(false);
    const sharing = { owner: 'user:default/jane' };
    expect((await save('clip', { details, sharing })).status).toBe(403);
    expect(text(CLIP_PATH)).toBe(CLIP);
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
    const theirs = CLIP.replace('title: Clip', 'title: Theirs');
    put(CLIP_PATH, theirs);
    const response = await send('clip', version, { details });
    expect(response.status).toBe(409);
    expect(text(CLIP_PATH)).toBe(theirs);

    const old = (await get('beach')).body.version;
    await save('beach', { details: { title: 'Theirs', tags: [] } });
    expect((await send('beach', old, { details })).status).toBe(409);
    expect(github.filesOn('main')['media/a b/beach.yaml']).toMatch('Theirs');
  });

  it('keeps files that someone else adds at the same moment', async () => {
    const { get, send, put, text, github } = await start();
    const { version } = (await get('clip')).body;
    const file =
      '    - { role: proxy, store: nas, path: p.mp4, mimeType: video/mp4 }\n';
    const putTree = github.putTree.bind(github);
    jest.spyOn(github, 'putTree').mockImplementationOnce(files => {
      put(CLIP_PATH, CLIP + file);
      return putTree(files);
    });
    const response = await send('clip', version, {
      details: { title: 'Mine', tags: [] },
    });
    expect(response.status).toBe(200);
    const written = parse(text(CLIP_PATH));
    expect(written.metadata.title).toBe('Mine');
    expect(written.spec.files).toHaveLength(2);
  });

  it('refuses YAML that is now about another asset, or is gone', async () => {
    const { get, put } = await start();
    put(CLIP_PATH, CLIP.replace('name: clip', 'name: other'));
    expect((await get('clip')).status).toBe(409);
  });

  it.each([
    [{ version: 1, change: {} }],
    [{ version: 'x' }],
    [{ version: 'x', change: { details: { tags: ['No Way'] } } }],
    [{ version: 'x', change: { details: { tags: [] }, files: [] } }],
    [{ version: 'x', change: { location: { latitude: 91, longitude: 0 } } }],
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
