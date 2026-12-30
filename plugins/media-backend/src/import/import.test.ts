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
import { eventsServiceRef } from '@backstage/plugin-events-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import {
  createMediaStoresService,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { createInMemoryStorageService } from '@beverts312/backstage-plugin-storage-node';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { parse } from 'yaml';
import mediaPlugin from '../index';
import { toEntityName } from './names';

const bucket = (name: string, spec: object = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name,
    annotations: { 'backstage.io/managed-by-location': 'file:/buckets/a.yaml' },
  },
  spec: {
    type: 'bucket',
    owner: 'studio',
    vendor: 'google',
    externalId: `acme-${name}`,
    ...spec,
  } as Entity['spec'],
});
const asset = (name: string, location = ''): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: {
    name,
    annotations: { 'backstage.io/managed-by-location': location },
  },
  spec: {},
});
const jane: Entity = {
  apiVersion: 'v1',
  kind: 'User',
  metadata: { name: 'jane' },
  spec: {},
};
const LIBRARY = 'resource:default/library';
const RAW = 'resource:default/raw';

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

async function start(
  options: {
    denied?: string;
    defaults?: object;
    entities?: Entity[];
    /** What is mounted at /media. */
    folder?: string;
  } = {},
) {
  const { denied, defaults = { entityBucket: 'library' } } = options;
  const data = {
    media: { buckets: { locations: ['/buckets/'] }, defaults },
    ...(options.folder && {
      storage: {
        mounts: {
          entity: 'component:default/app',
          paths: [{ path: '/media', folder: options.folder }],
        },
      },
    }),
  };
  const config = new ConfigReader(data);
  const catalog = catalogServiceMock({
    entities: [
      bucket('library'),
      bucket('raw'),
      bucket('site', { publicAccess: true }),
      jane,
      ...(options.entities ?? []),
    ],
  });
  const storage = createInMemoryStorageService({ config });
  const open = (name: string) =>
    storage.connect({ vendor: 'google', bucket: `acme-${name}` });
  const put = async (name: string, key: string, text = 'x') =>
    (await open(name)).put(key, Buffer.from(text), {
      contentType: 'text/plain',
    });
  const read = async (key: string) =>
    parse((await (await open('library')).download(key)).toString());
  await put('raw', 'day 1/Beach_at dawn.mov', '12345');
  await put('site', 'logo.png');
  const events = { publish: jest.fn(async () => {}), subscribe: jest.fn() };
  const audit: any[] = [];
  const backend = await startTestBackend({
    features: [
      mediaPlugin,
      mockServices.rootConfig.factory({ data }),
      mockServices.permissions.mock({
        authorize: async (requests: any[]) =>
          requests.map(({ permission }) => ({
            result:
              permission.name === denied
                ? AuthorizeResult.DENY
                : AuthorizeResult.ALLOW,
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
        factory: () => events,
      }),
      createServiceFactory({
        service: mediaStoresServiceRef,
        deps: {},
        factory: () =>
          createMediaStoresService({
            config,
            s3: createInMemoryS3Service({ config }),
            gcs: createInMemoryGcsService({ config }),
            catalog: { auth: mockServices.auth(), catalog, storage },
          }),
      }),
    ],
  });
  cleanup.push(() => backend.stop());
  const agent = request.agent(backend.server);
  agent.set('Authorization', mockCredentials.user.header());
  const info = (ref: string) =>
    agent.get('/api/media/imports').query({ bucket: ref });
  const send = (body: object = {}) =>
    agent.post('/api/media/imports').send({
      bucket: RAW,
      path: 'day 1/Beach_at dawn.mov',
      details: { title: 'Beach at dawn!', tags: ['drone'] },
      sharing: { owner: 'user:default/jane' },
      ...body,
    });
  return { agent, info, send, put, read, events, audit, open };
}

describe('a file system', () => {
  const NAS = 'resource:default/nas';
  const nas: Entity = {
    ...bucket('nas'),
    spec: {
      type: 'filesystem',
      mounts: [{ by: 'component:default/app', path: '/media' }],
    },
  };
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'media-import-'));
    writeFileSync(join(folder, 'clip.mp4'), '0123456789');
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('has files to import, which stay there', async () => {
    const { info, send, read } = await start({ entities: [nas], folder });
    expect((await info(NAS)).body).toMatchObject({ isPublic: false });
    const { status } = await send({ bucket: NAS, path: 'clip.mp4' });
    expect(status).toBe(201);
    const { spec } = await read('assets/beach-at-dawn/asset.yaml');
    expect(spec.files).toEqual([
      {
        ...{ role: 'original', store: NAS, path: 'clip.mp4' },
        ...{ mimeType: 'video/mp4', size: 10 },
      },
    ]);
  });

  it('streams the file of an asset, in ranges too', async () => {
    const clip = {
      ...asset('clip'),
      spec: {
        ...{ type: 'video', owner: 'user:default/jane' },
        files: [
          {
            ...{ role: 'original', store: NAS, path: 'clip.mp4' },
            mimeType: 'video/mp4',
          },
        ],
      },
    };
    const { agent } = await start({ entities: [nas, clip], folder });
    const res = await agent
      .get('/api/media/assets/default/clip/files/0')
      .set('Range', 'bytes=2-4');
    expect(res.status).toBe(206);
    expect(res.body.toString()).toBe('234');
  });

  it('is one of the storage locations, also while it is gone', async () => {
    const { agent } = await start({ entities: [nas], folder });
    const get = async () => (await agent.get('/api/media/storage')).body;
    expect(await get()).toMatchObject({
      entityBucket: LIBRARY,
      fileSystems: [{ ref: NAS, isAvailable: true }],
    });
    rmSync(folder, { recursive: true });
    expect((await get()).fileSystems).toEqual([
      { ref: NAS, isAvailable: false },
    ]);
  });

  it('can not be used if it is mounted elsewhere', async () => {
    const { info, agent } = await start({ entities: [nas] });
    expect((await info(NAS)).status).toBe(404);
    const { body } = await agent.get('/api/media/storage');
    expect(body.fileSystems).toBeUndefined();
  });
});

describe('/storage/usage', () => {
  const clip: Entity = {
    ...asset('clip'),
    spec: {
      ...{ type: 'video', owner: 'user:default/jane' },
      files: [
        {
          ...{ role: 'original', store: RAW, path: 'clip.mp4' },
          ...{ mimeType: 'video/mp4', size: 1024 ** 3 },
        },
      ],
    },
  };
  const priced = bucket('raw', { region: 'us-central1' });

  it('gives the size and cost of the files of assets', async () => {
    const { agent } = await start({ entities: [clip, priced] });
    const { status, body } = await agent.get('/api/media/storage/usage');
    expect(status).toBe(200);
    expect(body).toEqual({
      hasCosts: true,
      locations: [
        {
          ...{ id: 'google/acme-raw', name: 'raw', ref: RAW, type: 'gcs' },
          ...{ files: 1, unsizedFiles: 0, bytes: 1024 ** 3 },
          monthlyCost: 0.02,
        },
      ],
    });
  });

  it('leaves out the cost for those who may not see it', async () => {
    const { agent } = await start({
      ...{ entities: [clip, priced], denied: 'storage.usage.read' },
    });
    const { body } = await agent.get('/api/media/storage/usage');
    expect(body.hasCosts).toBe(false);
    expect(body.locations[0].bytes).toBe(1024 ** 3);
    expect(body.locations[0]).not.toHaveProperty('monthlyCost');
  });

  it('is only for those who are signed in', async () => {
    const { agent } = await start();
    const { status } = await agent
      .get('/api/media/storage/usage')
      .set('Authorization', mockCredentials.none.header?.() ?? '');
    expect(status).toBe(401);
  });
});

describe('/imports', () => {
  it('relates the asset to entities', async () => {
    const { send, read } = await start();
    const { status } = await send({ relatedTo: ['Place:House'] });
    expect(status).toBe(201);
    const { spec } = await read('assets/beach-at-dawn/asset.yaml');
    expect(spec.relatedTo).toEqual(['place:default/house']);
    expect((await send({ relatedTo: ['house'] })).status).toBe(400);
  });

  it('keeps when it was made', async () => {
    const { send, read } = await start();
    const capturedAt = '2026-07-04T06:12:00Z';
    expect((await send({ capturedAt })).status).toBe(201);
    const { spec } = await read('assets/beach-at-dawn/asset.yaml');
    expect(spec.capturedAt).toBe(capturedAt);
  });

  it('writes the YAML of a file to its own folder in the entity bucket', async () => {
    const { info, send, read, events, audit, open } = await start();
    expect((await info(RAW)).body).toEqual({
      isPublic: false,
      target: `${LIBRARY}: assets/<name>/asset.yaml`,
    });
    const { status, body } = await send({
      sharing: { owner: 'user:jane', access: { readers: ['user:jane'] } },
    });
    expect(status).toBe(201);
    expect(body).toEqual({
      entityRef: 'mediaasset:default/beach-at-dawn',
      source: `${LIBRARY}: assets/beach-at-dawn/asset.yaml`,
    });
    expect(await read('assets/beach-at-dawn/asset.yaml')).toEqual({
      apiVersion: 'media.beverts312.io/v1alpha1',
      kind: 'MediaAsset',
      metadata: {
        name: 'beach-at-dawn',
        title: 'Beach at dawn!',
        tags: ['drone'],
      },
      spec: {
        type: 'video',
        owner: 'user:default/jane',
        access: { readers: ['user:default/jane'] },
        files: [
          {
            role: 'original',
            store: RAW,
            path: 'day 1/Beach_at dawn.mov',
            mimeType: 'video/quicktime',
            size: 5,
          },
        ],
      },
    });
    expect(events.publish).toHaveBeenCalledWith({
      topic: 'media.entities.changed',
      eventPayload: {},
    });
    expect(audit).toEqual([
      {
        id: 'asset-import',
        bucket: RAW,
        path: 'day 1/Beach_at dawn.mov',
        asset: 'mediaasset:default/beach-at-dawn',
      },
    ]);
    // The file stays where it is.
    expect((await (await open('library')).list({})).objects).toEqual([]);
  });

  it('never uses a name or folder that is taken', async () => {
    const { send, put, read } = await start({
      entities: [asset('beach-at-dawn')],
    });
    await put('library', 'assets/sunset/thumb.jpg');
    const names = await Promise.all([send(), send()]);
    const refs = names.map(({ body }) => body.entityRef);
    const taken = /^mediaasset:default\/beach-at-dawn-[0-9a-f]{8}$/;
    expect(refs).toEqual([
      expect.stringMatching(taken),
      expect.stringMatching(taken),
    ]);
    expect(new Set(refs).size).toBe(2);
    const sunset = await send({ details: { title: 'Sunset', tags: [] } });
    expect(sunset.body.entityRef).toMatch(
      /^mediaasset:default\/sunset-[0-9a-f]{8}$/,
    );
    // Without a title, it is named after the file.
    const { body } = await send({ details: { tags: [] } });
    expect(body.entityRef).toMatch(taken);
    const name = body.entityRef.split('/')[1];
    const { metadata } = await read(`assets/${name}/asset.yaml`);
    expect(metadata).toEqual({ name });
  });

  it('only lets everyone view a file of a public bucket', async () => {
    const { info, send } = await start();
    const site = 'resource:default/site';
    expect((await info(site)).body.isPublic).toBe(true);
    const file = { bucket: site, path: 'logo.png' };
    const restricted = await send({
      ...file,
      sharing: { owner: 'user:jane', access: { readers: ['user:jane'] } },
    });
    expect(restricted.status).toBe(400);
    expect(restricted.body.error.message).toContain('The bucket is public');
    expect((await send(file)).status).toBe(201);
  });

  it.each([
    ['a file that is not media', { path: 'a.txt' }, 400, 'not a video'],
    ['a file that is not there', { path: 'b.mov' }, 404, 'not there any more'],
    ['a path out of it', { path: '../b.mov' }, 400, 'path: Must be'],
    ['another kind', { bucket: 'user:jane' }, 404, 'no such bucket'],
    ['no bucket', { bucket: undefined }, 400, 'bucket: Must be'],
    ['no owner', { sharing: undefined }, 400, 'details and sharing'],
    [
      'an owner that is not there',
      { sharing: { owner: 'user:default/jnae' } },
      400,
      'Nobody could manage',
    ],
    ['a wrong date', { capturedAt: 'today' }, 400, 'capturedAt: Must be'],
    [
      'an unknown field',
      { details: { tags: [], name: 'x' } },
      400,
      'Unrecognized key',
    ],
  ])('refuses %s', async (_, body, status, message) => {
    const { send, open, audit } = await start();
    const answer = await send(body);
    expect(answer.status).toBe(status);
    expect(answer.body.error.message).toContain(message);
    const { objects } = await (
      await open('library')
    ).list({ prefix: 'assets', recursive: true });
    expect(objects).toEqual([]);
    expect(audit).toEqual([
      expect.objectContaining({ error: expect.any(String) }),
    ]);
  });

  it.each(['media.asset.import', 'storage.object.read'])(
    'needs %s',
    async denied => {
      const { info, send } = await start({ denied });
      expect((await info(RAW)).status).toBe(403);
      expect((await send()).status).toBe(403);
    },
  );

  it.each([
    ['there is no entity bucket', {}, 'Set media.defaults.entityBucket'],
    [
      'it is not in the catalog',
      { entityBucket: 'gone' },
      'There is no bucket resource:default/gone',
    ],
    ['it is public', { entityBucket: 'site' }, 'is public'],
  ])('says so if %s', async (_, defaults, message) => {
    const { info, send } = await start({ defaults });
    expect((await info(RAW)).body.error.message).toContain(message);
    expect((await send()).status).toBeGreaterThanOrEqual(400);
  });
});

describe('/details of an asset in the entity bucket', () => {
  const YAML = `# Mine.
apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata: { name: clip }
spec:
  type: video
  owner: user:default/jane
  files:
    - { role: original, store: ${RAW}, path: a.mov, mimeType: video/quicktime }
`;
  const url = '/api/media/details/default/clip';
  const at = (ref: string) => `media-bucket:${ref}/assets/clip/asset.yaml`;

  it('changes its YAML there', async () => {
    const { agent, put, open, events } = await start({
      entities: [asset('clip', at(LIBRARY))],
    });
    await put('library', 'assets/clip/asset.yaml', YAML);
    const { body } = await agent.get(url);
    expect(body).toMatchObject({
      isEditable: true,
      source: `${LIBRARY}: assets/clip/asset.yaml`,
    });
    const change = { details: { title: 'Clip', tags: [] } };
    const saved = await agent.put(url).send({ version: body.version, change });
    expect(saved.body).toEqual({ changed: ['title'] });
    const text = (
      await (await open('library')).download('assets/clip/asset.yaml')
    ).toString();
    expect(text).toContain('# Mine.');
    expect(text).toContain('title: Clip');
    expect(events.publish).toHaveBeenCalledTimes(1);

    const again = await agent.put(url).send({ version: body.version, change });
    expect(again.status).toBe(409);
  });

  it('does not touch those in another bucket', async () => {
    const { agent } = await start({ entities: [asset('clip', at(RAW))] });
    expect((await agent.get(url)).body.isEditable).toBe(false);
  });
});

describe('toEntityName', () => {
  it.each([
    ['Beach at dawn!', undefined, 'beach-at-dawn'],
    ['Été', '3f9a1c07', 'ete-3f9a1c07'],
    ['x'.repeat(80), '3f9a1c07', `${'x'.repeat(54)}-3f9a1c07`],
  ])('makes a name of %j', (title, suffix, name) => {
    expect(toEntityName(title, suffix)).toBe(name);
  });

  it('has one for a title in another script', () => {
    expect(toEntityName('海')).toMatch(/^asset-[0-9a-f]{10}$/);
  });
});
