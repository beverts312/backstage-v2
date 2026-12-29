import { ConflictError } from '@backstage/errors';
import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import fsPromises from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable } from 'stream';
import { createMediaStoresService } from './createMediaStoresService';
import { mediaStoresServiceRef } from './serviceRef';
import { MediaListOptions, MediaStore, MediaStoresService } from './types';

const text = { contentType: 'text/plain' };

async function readAll(stream: Readable): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString();
}

let root: string;
let data: object;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'media-store-'));
  data = {
    s3: { buckets: [{ name: 'footage', prefix: 'root' }] },
    gcs: { buckets: [{ name: 'stills', prefix: 'root' }] },
    media: {
      stores: [
        { name: 'archive', type: 's3', bucket: 'footage' },
        { name: 'cloud', type: 'gcs', bucket: 'stills' },
        { name: 'nas', type: 'file', root },
      ],
    },
  };
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const create = (): MediaStoresService => {
  const config = new ConfigReader(data as any);
  return createMediaStoresService({
    config,
    s3: createInMemoryS3Service({ config }),
    gcs: createInMemoryGcsService({ config }),
  });
};

describe.each([
  ['archive', 's3'],
  ['cloud', 'gcs'],
  ['nas', 'file'],
])('store %s of type %s', (name, type) => {
  let store: MediaStore;
  beforeEach(async () => {
    store = await create().store(name);
    // Every store has something in it, as a new folder store must.
    await (type === 'file'
      ? writeFileSync(join(root, 'zz'), 'last')
      : store.put('zz', Buffer.from('last'), text));
  });

  it('only writes over the version that it was told', async () => {
    const put = (body: string, ifMatch?: string | null) =>
      store.put('a.txt', Buffer.from(body), { ...text, ifMatch });
    const first = await put('one', null);
    await expect(put('two', null)).rejects.toThrow(ConflictError);
    const second = await put('three', first.etag);
    expect((await store.head('a.txt'))?.etag).toBe(second.etag);
    await expect(put('four', first.etag)).rejects.toThrow(ConflictError);

    // Of those at the same time, only one wins.
    const results = await Promise.allSettled(
      ['five!', 'six!!!', 'seven!!'].map(body => put(body, second.etag)),
    );
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);

    const stream = () =>
      store.put('b.txt', Readable.from(['x']), { ...text, ifMatch: null });
    await stream();
    await expect(stream()).rejects.toThrow(ConflictError);
    await expect(
      store.put('gone.txt', Buffer.from('x'), { ...text, ifMatch: '1' }),
    ).rejects.toThrow(ConflictError);
    await store.checkWritable();
  });

  const listAll = async (options: MediaListOptions = {}) => {
    const files: string[] = [];
    const folders: string[] = [];
    let pageToken: string | undefined;
    let pages = 0;
    do {
      const page = await store.list({ ...options, pageToken });
      const count = page.files.length + page.folders.length;
      expect(count).toBeLessThanOrEqual(options.maxResults ?? Infinity);
      files.push(...page.files.map(f => f.path));
      folders.push(...page.folders);
      pageToken = page.nextPageToken;
      pages++;
    } while (pageToken);
    return { files, folders, pages };
  };

  it('has its name and type', () => {
    expect(store).toMatchObject({ name, type });
  });

  it('writes, describes, reads and replaces files', async () => {
    const path = '2026/ü (1)+&#?.txt';
    const start = Date.now();
    const info = await store.put(path, Buffer.from('hello'), text);
    expect(info).toEqual({
      path,
      size: 5,
      etag: expect.stringMatching(/./),
      updated: expect.any(Date),
    });
    expect(Math.abs(info.updated.getTime() - start)).toBeLessThan(5000);
    expect(await store.head(path)).toEqual(info);
    expect(await readAll(await store.read(path))).toBe('hello');

    const replaced = await store.put(path, Readable.from(['by', 'e!!']), text);
    expect(replaced.size).toBe(5);
    expect(replaced.etag).not.toBe(info.etag);
    expect(await readAll(await store.read(path))).toBe('bye!!');
  });

  it('reads ranges, large and empty files', async () => {
    const large = 'abcdefgh'.repeat(50_000);
    await store.put('large', Readable.from([Buffer.from(large)]), text);
    expect(await readAll(await store.read('large'))).toBe(large);
    const range = { start: 100_001, end: 300_000 };
    expect(await readAll(await store.read('large', { range }))).toBe(
      large.slice(100_001, 300_001),
    );
    const first = { start: 0, end: 0 };
    expect(await readAll(await store.read('large', { range: first }))).toBe(
      'a',
    );
    await store.put('empty', Buffer.alloc(0), text);
    expect(await readAll(await store.read('empty'))).toBe('');
    const cancelled = await store.read('large');
    cancelled.destroy();
  });

  it('knows what is missing', async () => {
    await store.put('a/b', Buffer.from('x'), text);
    for (const path of ['gone', 'a', 'a/gone', 'gone/b', 'a/b/c']) {
      expect(await store.head(path)).toBeUndefined();
      await expect(store.read(path)).rejects.toMatchObject({
        name: 'NotFoundError',
      });
    }
    expect(await store.list({ folder: 'gone' })).toEqual({
      files: [],
      folders: [],
    });
  });

  it('refuses paths that could leave the store', async () => {
    const invalid = { name: 'InputError' };
    for (const path of [
      '',
      '.',
      '..',
      '../x',
      'a/../../x',
      'a/./b',
      '/etc/passwd',
      'a//b',
      'a/',
      'a\\..\\b',
      'a\0b',
      'x'.repeat(1025),
    ]) {
      const calls = [
        store.head(path),
        store.read(path),
        store.put(path, Buffer.from('x'), text),
        store.list({ folder: path }),
        ...(store.signedReadUrl
          ? [store.signedReadUrl(path, { expiresIn: 60 })]
          : []),
      ];
      for (const call of calls.map(c => c.catch(error => error))) {
        expect(await call).toMatchObject(invalid);
      }
    }
  });

  it('needs a content type, and keeps nothing of a failed write', async () => {
    await expect(
      store.put('a', Buffer.from('x'), { contentType: '' }),
    ).rejects.toMatchObject({ name: 'InputError' });
    await store.put('kept', Buffer.from('old'), text);
    const failing = () =>
      Readable.from(
        (async function* chunks() {
          yield Buffer.from('half');
          throw new Error('lost connection');
        })(),
      );
    await expect(store.put('a', failing(), text)).rejects.toThrow(/lost/);
    await expect(store.put('kept', failing(), text)).rejects.toThrow(/lost/);
    expect(await readAll(await store.read('kept'))).toBe('old');
    expect((await listAll()).files).toEqual(['kept', 'zz']);
  });

  it.each([1, 2, 3, undefined])(
    'lists in the same order, by pages of %s',
    async maxResults => {
      // `.` and `-` sort before `/`, so `a/` comes between its namesakes.
      const paths = ['B', 'a-1', 'a.txt', 'a/b', 'a/c/d', 'a/c/e', 'a/f', 'a0'];
      for (const path of [...paths].reverse()) {
        await store.put(path, Buffer.from('x'), text);
      }
      expect(await listAll({ recursive: true, maxResults })).toMatchObject({
        files: [...paths, 'zz'],
        folders: [],
      });
      expect(await listAll({ maxResults })).toMatchObject({
        files: ['B', 'a-1', 'a.txt', 'a0', 'zz'],
        folders: ['a'],
      });
      expect(await listAll({ folder: 'a', maxResults })).toMatchObject({
        files: ['a/b', 'a/f'],
        folders: ['a/c'],
      });
      expect(
        await listAll({ folder: 'a', recursive: true, maxResults }),
      ).toMatchObject({ files: ['a/b', 'a/c/d', 'a/c/e', 'a/f'] });
      const { pages } = await listAll({ recursive: true, maxResults });
      expect(pages).toBe(Math.ceil(9 / (maxResults ?? 9)));
    },
  );

  it('gives the same details in a list', async () => {
    const info = await store.put('a/b', Buffer.from('x'), text);
    expect((await store.list({ folder: 'a' })).files).toEqual([info]);
  });
});

describe('new files in a folder that several processes use', () => {
  const write = (store: MediaStore, body: string) =>
    store.put('new.txt', Readable.from([body]), { ...text, ifMatch: null });

  it.each([true, false])('are never written over, links: %s', async links => {
    writeFileSync(join(root, 'zz'), 'last');
    if (!links) {
      // As on some network disks.
      jest
        .spyOn(fsPromises, 'link')
        .mockRejectedValue(Object.assign(new Error('no'), { code: 'EPERM' }));
    }
    // Each has its own lock, as two processes would.
    const stores = await Promise.all(
      Array.from({ length: links ? 20 : 1 }, () => create().store('nas')),
    );
    const results = await Promise.allSettled(
      stores.map((store, i) => write(store, `from ${i}`)),
    );
    const done = results.flatMap((r, i) =>
      r.status === 'fulfilled' ? [i] : [],
    );
    expect(done).toHaveLength(1);
    expect(await readAll(await stores[0].read('new.txt'))).toBe(
      `from ${done[0]}`,
    );
    await expect(write(await create().store('nas'), 'later')).rejects.toThrow(
      ConflictError,
    );
    expect(readdirSync(root).sort()).toEqual(['new.txt', 'zz']);
    jest.restoreAllMocks();
  });
});

describe('signed URLs', () => {
  it.each(['archive', 'cloud'])('come from the bucket of %s', async name => {
    const url = await (
      await create().store(name)
    ).signedReadUrl!('a/b.mp4', {
      expiresIn: 60,
      contentType: 'video/mp4',
      download: 'clip.mp4',
    });
    expect(url).toContain('/root/a/b.mp4?');
    expect(url).toContain('video%2Fmp4');
    expect(url).toContain('clip.mp4');
  });

  it('are not there for a folder', async () => {
    expect((await create().store('nas')).signedReadUrl).toBeUndefined();
  });
});

describe('media.stores', () => {
  const withStores = (stores: object[], rest: object = {}) => {
    data = { ...data, ...rest, media: { stores } };
    return create;
  };

  it('has only the configured stores', async () => {
    expect(await create().listStores()).toEqual(['archive', 'cloud', 'nas']);
    await expect(create().store('other')).rejects.toThrow(
      /not in media.stores/,
    );
    data = {};
    expect(await create().listStores()).toEqual([]);
  });

  it.each([
    [{ name: 'A b', type: 'file', root: '/x' }, /\[0\].name: 'A b'/],
    [{ name: 'a', type: 'ftp' }, /\[0\].type: 'ftp'/],
    [{ name: 'a', type: 's3', bucket: 'other' }, /not in s3.buckets/],
    [{ name: 'a', type: 'gcs', bucket: 'footage' }, /not in gcs.buckets/],
    [{ name: 'a', type: 's3' }, /bucket/],
    [{ name: 'a', type: 's3', bucket: 'footage', root: '/x' }, /\[0\].root/],
    [{ name: 'a', type: 'file', root: '/x', bucket: 'b' }, /\[0\].bucket/],
    [{ name: 'a', type: 'file' }, /root/],
    [{ name: 'a', type: 'file', root: 'media' }, /absolute/],
    [{ name: 'a', type: 'file', root: '/' }, /absolute/],
    [{ name: 'a', type: 'file', root: '/x/..' }, /absolute/],
  ])('refuses %j', (store, message) => {
    expect(withStores([store])).toThrow(message);
  });

  it('refuses the same name twice', () => {
    const store = { name: 'a', type: 'file', root: '/x' };
    expect(withStores([store, store])).toThrow(
      /\[1\].name: 'a' is there twice/,
    );
  });

  it.each([
    ['s3', 'authenticated'],
    ['s3', 'public'],
    ['gcs', 'authenticated'],
    ['gcs', 'public'],
  ])('refuses an %s bucket that is served as %s', async (type, http) => {
    withStores([{ name: 'a', type, bucket: 'open' }], {
      [type]: { buckets: [{ name: 'open', http }] },
    });
    expect(create).toThrow(`'open' has http: ${http}`);
    // It also stops a backend with a plugin that uses the stores.
    await expect(startWith(data)).rejects.toThrow(`'open' has http: ${http}`);
  });

  it('is a service for plugins', async () => {
    const { stores, backend } = await startWith(data);
    expect(await stores?.listStores()).toEqual(['archive', 'cloud', 'nas']);
    await backend.stop();
  });

  async function startWith(config: object) {
    let stores: MediaStoresService | undefined;
    const plugin = createBackendPlugin({
      pluginId: 'test',
      register(reg) {
        reg.registerInit({
          deps: { service: mediaStoresServiceRef, logger: coreServices.logger },
          async init({ service }) {
            stores = service;
          },
        });
      },
    });
    const backend = await startTestBackend({
      features: [
        plugin,
        mockServices.rootConfig.factory({ data: config as any }),
      ],
    });
    return { stores, backend };
  }
});
