import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { MediaScan } from '@beverts312/backstage-plugin-media-common';
import {
  MediaStore,
  readMediaStoreLocations,
} from '@beverts312/backstage-plugin-media-node';
import { MountedFolder } from '@beverts312/backstage-plugin-storage-node';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { asset, bucket, LIBRARY, RAW, start } from '../__testUtils__/start';
import { MediaScanner } from './MediaScanner';
import { ScanStore } from './ScanStore';

jest.setTimeout(60_000);

const withFiles = (name: string, store: string, ...paths: string[]) => ({
  ...asset(name),
  spec: {
    ...{ type: 'video', owner: 'user:default/jane' },
    files: paths.map(path => ({
      ...{ role: 'original', store, path, mimeType: 'video/mp4' },
    })),
  },
});
const NAS = 'resource:default/nas';
const nas: Entity = {
  ...bucket('nas'),
  spec: {
    type: 'filesystem',
    mounts: [{ by: 'component:default/app', path: '/media' }],
  },
};
const folders: string[] = [];
function createFolder(...files: string[]) {
  const folder = mkdtempSync(join(tmpdir(), 'media-scan-'));
  folders.push(folder);
  for (const file of files) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), 'x');
  }
  return folder;
}
afterEach(() =>
  folders
    .splice(0)
    .forEach(folder => rmSync(folder, { recursive: true, force: true })),
);

async function until<T>(
  get: () => Promise<T>,
  isDone: (value: T) => boolean,
): Promise<T> {
  for (let i = 0; i < 200; i++) {
    const value = await get();
    if (isDone(value)) {
      return value;
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error('It took too long');
}

async function startWithScans(options: Parameters<typeof start>[0] = {}) {
  const backend = await start(options);
  const { agent } = backend;
  const post = (body: object) => agent.post('/api/media/scans').send(body);
  const scan = async (body: object): Promise<MediaScan> => {
    const { status, body: started } = await post(body);
    expect(status).toBe(201);
    return until(
      async () => (await agent.get(`/api/media/scans/${started.id}`)).body,
      ({ state }) => state !== 'running',
    );
  };
  const files = async (id: string, query: object = {}) =>
    (await agent.get(`/api/media/scans/${id}/files`).query(query)).body;
  const pathsOf = async (id: string, query?: object) =>
    (await files(id, query)).files.map(({ path }: any) => path);
  return { ...backend, post, scan, files, pathsOf };
}

describe('/scans', () => {
  it('finds media at any depth that no asset has', async () => {
    const { put, scan, files, pathsOf, agent, audit } = await startWithScans({
      entities: [withFiles('known', RAW, 'known.mp4')],
    });
    await put('raw', 'known.mp4');
    await put('raw', 'a/b/song.mp3', '123');
    await put('raw', 'a/notes.txt');
    await put('raw', 'a/.trash/old.mp4');
    await put('raw', '@eaDir/thumb.jpg');
    const done = await scan({ bucket: 'resource:raw' });
    expect(done).toEqual({
      ...{ id: expect.any(String), bucket: RAW, folder: '', state: 'done' },
      ...{ seen: 6, found: 2, startedBy: 'user:default/mock' },
      ...{ startedAt: expect.any(String), finishedAt: expect.any(String) },
    });
    expect(await files(done.id)).toEqual({
      files: [
        {
          ...{ path: 'a/b/song.mp3', type: 'audio', size: 3 },
          updated: expect.any(String),
        },
        expect.objectContaining({ path: 'day 1/Beach_at dawn.mov' }),
      ],
    });
    expect(await pathsOf(done.id, { type: 'video' })).toHaveLength(1);
    expect(await pathsOf(done.id, { search: 'BEACH_' })).toHaveLength(1);
    expect(await pathsOf(done.id, { search: 'a%b' })).toEqual([]);
    const first = await files(done.id, { limit: 1 });
    expect(first.nextAfter).toBe('a/b/song.mp3');
    expect(
      await pathsOf(done.id, { limit: 1, after: first.nextAfter }),
    ).toEqual(['day 1/Beach_at dawn.mov']);
    const { body } = await agent.get('/api/media/scans');
    expect(body).toEqual({ scans: [done] });
    expect(audit).toEqual([
      { id: 'asset-scan', bucket: 'resource:raw', folder: '', scan: done.id },
    ]);
  });

  it('looks only in one folder, and replaces the scan before', async () => {
    const { put, scan, pathsOf, agent } = await startWithScans();
    await put('raw', 'a/1.mp4');
    await put('raw', 'ab/2.mp4');
    const first = await scan({ bucket: RAW, folder: 'a/' });
    expect(await pathsOf(first.id)).toEqual(['a/1.mp4']);
    const second = await scan({ bucket: RAW, folder: 'a/' });
    const all = await scan({ bucket: RAW });
    const { body } = await agent.get('/api/media/scans');
    expect(body.scans.map(({ id }: MediaScan) => id).sort()).toEqual(
      [second.id, all.id].sort(),
    );
    expect((await agent.get(`/api/media/scans/${first.id}`)).status).toBe(404);
  });

  it('leaves out what Backstage makes', async () => {
    const { put, scan, pathsOf } = await startWithScans();
    await put('library', 'assets/gone/thumbnail.jpg');
    await put('library', 'other/a.jpg');
    await put('raw', 'assets/a.jpg');
    const library = await scan({ bucket: LIBRARY });
    expect(await pathsOf(library.id)).toEqual(['other/a.jpg']);
    const raw = await scan({ bucket: RAW, folder: 'assets/' });
    expect(await pathsOf(raw.id)).toEqual(['assets/a.jpg']);
  });

  it('leaves out what it makes in the places of a storage location', async () => {
    const films = bucket('films', {
      media: {
        thumbnails: { bucket: 'raw', path: 'thumbs' },
        proxies: { bucket: 'site' },
      },
    });
    const { put, scan, pathsOf } = await startWithScans({ entities: [films] });
    await put('raw', 'thumbs/assets/gone/thumbnail.jpg');
    await put('raw', 'thumbs/mine.jpg');
    await put('raw', 'assets/a.jpg');
    const { id } = await scan({ bucket: RAW });
    expect(await pathsOf(id)).toEqual(
      expect.arrayContaining(['assets/a.jpg', 'thumbs/mine.jpg']),
    );
    expect(await pathsOf(id)).not.toContain('thumbs/assets/gone/thumbnail.jpg');
  });

  it('forgets a file once it is imported', async () => {
    const { scan, send, agent, files } = await startWithScans();
    const { id, found } = await scan({ bucket: RAW });
    expect(found).toBe(1);
    expect((await send()).status).toBe(201);
    expect((await agent.get(`/api/media/scans/${id}`)).body.found).toBe(0);
    expect(await files(id)).toEqual({ files: [] });
  });

  it('says why it failed', async () => {
    const folder = createFolder('a.mp4');
    const { scan } = await startWithScans({ entities: [nas], folder });
    rmSync(folder, { recursive: true });
    expect(await scan({ bucket: NAS })).toMatchObject({
      state: 'failed',
      reason: `Could not list the files in ${NAS}. Try again later.`,
    });
  });

  it.each(['media.asset.import', 'storage.object.read'])(
    'needs %s',
    async denied => {
      const { agent, post } = await startWithScans({ denied });
      expect((await post({ bucket: RAW })).status).toBe(403);
      expect((await agent.get('/api/media/scans')).status).toBe(403);
    },
  );

  it.each([
    ['a bucket that is not there', { bucket: 'resource:gone' }, 404],
    ['a folder without a slash', { bucket: RAW, folder: 'a' }, 400],
    ['a folder out of it', { bucket: RAW, folder: '../' }, 400],
    ['no bucket', {}, 400],
  ])('refuses %s', async (_, body, status) => {
    const { post } = await startWithScans();
    expect((await post(body)).status).toBe(status);
  });

  it('has no scan by a wrong ID', async () => {
    const { agent } = await startWithScans();
    expect((await agent.get('/api/media/scans/x/files')).status).toBe(404);
  });
});

describe('MediaScanner', () => {
  const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

  /** A scanner of its own, whose stores are the given ones. */
  async function createScanner(options: {
    stores: Record<string, Partial<MediaStore>>;
    entities?: Entity[];
    config?: object;
  }) {
    const knex = await databases.init('SQLITE_3');
    const scans = await ScanStore.create(
      mockServices.database.mock({ getClient: async () => knex }),
    );
    const { stores, entities = [], config = {} } = options;
    const scanner = new MediaScanner({
      auth: mockServices.auth(),
      catalog: catalogServiceMock({ entities }) as any,
      configured: readMediaStoreLocations(new ConfigReader(config)),
      ...{ defaults: {}, logger: mockServices.logger.mock(), scans },
      stores: {
        store: async (name: string) => {
          if (!stores[name]) {
            throw new Error(`No ${name}`);
          }
          return stores[name] as MediaStore;
        },
        listOutputPlaces: async () => [],
      } as any,
      pageSize: 2,
    });
    const end = (id: string) =>
      until(
        async () => (await scans.get(id))!,
        ({ state }) => state !== 'running',
      );
    const pathsOf = async (id: string) =>
      (await scans.listFiles(id, { limit: 100 })).map(({ path }) => path);
    return { knex, scans, scanner, end, pathsOf };
  }

  it('knows a file by any name of its store', async () => {
    const root = createFolder(
      ...['nested/a.mp4', 'nested/b.mp4', 'c.mp4', 'd.mp4', 'e.mp4', 'f.mp4'],
    );
    const { scanner, end, pathsOf } = await createScanner({
      entities: [
        nas,
        withFiles('one', 'inner', 'a.mp4'),
        withFiles('two', 'outer', `${root.split('/').pop()}/c.mp4`, 'd.mp4'),
        withFiles('three', NAS, 'e.mp4'),
        withFiles('four', 'gone', 'f.mp4'),
      ],
      stores: {
        [NAS]: new MountedFolder('nas', root),
        inner: new MountedFolder('inner', join(root, 'nested')),
        outer: new MountedFolder('outer', dirname(root)),
      },
    });
    const { id } = await scanner.start({
      ...{ bucket: NAS, folder: '', startedBy: 'user:default/jane' },
    });
    expect(await end(id)).toMatchObject({ state: 'done', seen: 6, found: 3 });
    expect(await pathsOf(id)).toEqual(['d.mp4', 'f.mp4', 'nested/b.mp4']);
  });

  it('knows a file in a folder that is a store of its own', async () => {
    const updated = new Date();
    const list = jest.fn(async () => ({
      files: ['films/a.mp4', 'films/b.mp4', 'c.mp4', 'a.mp4'].map(path => ({
        ...{ path, size: 1, etag: 'x', updated },
      })),
      folders: [],
    }));
    const { scanner, end, pathsOf } = await createScanner({
      config: {
        gcs: { buckets: [{ name: 'acme-raw' }] },
        media: { stores: [{ name: 'cloud', type: 'gcs', bucket: 'acme-raw' }] },
      },
      entities: [
        bucket('raw', { media: { store: 'films', path: 'films' } }),
        withFiles('one', 'films', 'a.mp4'),
        withFiles('two', 'cloud', 'c.mp4'),
      ],
      stores: { [RAW]: { list } },
    });
    const { id } = await scanner.start({
      ...{ bucket: RAW, folder: '', startedBy: 'user:default/jane' },
    });
    await end(id);
    expect(await pathsOf(id)).toEqual(['a.mp4', 'films/b.mp4']);
  });

  it('goes on where another backend stopped', async () => {
    const root = createFolder('1.mp4', '2.mp4', '3.mp4', '4.mp4', '5.mp4');
    const { knex, scans, scanner, end, pathsOf } = await createScanner({
      stores: { [NAS]: new MountedFolder('nas', root) },
      entities: [nas],
    });
    const { scan } = await scans.start({
      ...{ bucket: NAS, folder: '', startedBy: 'user:default/jane' },
    });
    await scans.savePage(scan.id, { nextToken: '2.mp4', seen: 2, files: [] });
    await scanner.maintain();
    expect(await scans.get(scan.id)).toMatchObject({ seen: 2 });

    await knex('media_scans').update({ heartbeat_at: new Date(0) });
    await scanner.maintain();
    expect(await end(scan.id)).toMatchObject({ state: 'done', seen: 5 });
    expect(await pathsOf(scan.id)).toEqual(['3.mp4', '4.mp4', '5.mp4']);
  });

  it('stops', async () => {
    let next = () => {};
    const waiting = new Promise<void>(resolve => {
      next = resolve;
    });
    const list = jest.fn(async () => {
      await waiting;
      return { files: [], folders: [], nextPageToken: 'x' };
    });
    const { scans, scanner } = await createScanner({
      stores: { [RAW]: { list } },
      entities: [bucket('raw')],
    });
    const options = { bucket: RAW, folder: '', startedBy: 'user:default/a' };
    const { id } = await scanner.start(options);
    expect((await scanner.start(options)).id).toBe(id);
    await until(
      async () => list.mock.calls.length,
      calls => calls > 0,
    );
    await scans.end(id, 'stopped');
    next();
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(list).toHaveBeenCalledTimes(1);
    expect(await scans.get(id)).toMatchObject({ state: 'stopped', seen: 0 });
  });
});
