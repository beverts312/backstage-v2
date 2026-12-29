import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { EntityProviderMutation } from '@backstage/plugin-catalog-node';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import {
  MediaStore,
  createMediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { mkdir, mkdtemp, rename, rm, utimes, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { IngestConfig } from './config';
import { MediaIngestProvider } from './MediaIngestProvider';

const yaml = (rest = '') =>
  `apiVersion: media.beverts312.io/v1alpha1\nkind: MediaAsset\n${rest}`;

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'media-ingest-'));
});
afterEach(async () => {
  jest.useRealTimers();
  await rm(root, { recursive: true });
});

/** Writes a file that was last changed some minutes ago. */
async function write(path: string, content = 'x', minutesAgo = 10) {
  const file = join(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
  const time = new Date(Date.now() - minutesAgo * 60_000);
  await utimes(file, time, time);
}

function getStore(type: 'file' | 's3' = 'file'): MediaStore {
  const config = new ConfigReader({
    s3: { buckets: [{ name: 'acme-media' }] },
    media: {
      stores: [
        type === 'file'
          ? { name: 'nas', type, root }
          : { name: 'nas', type, bucket: 'acme-media' },
      ],
    },
  });
  return createMediaStoresService({
    config,
    s3: createInMemoryS3Service({ config }),
    gcs: createInMemoryGcsService({ config }),
  }).store('nas');
}

function setup(options: Partial<IngestConfig> = {}, store = getStore()) {
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);
  const catalog = new Map<string, Entity>();
  const mutations: string[] = [];
  const provider = new MediaIngestProvider({
    store,
    logger,
    config: {
      id: 'nas',
      store: 'nas',
      path: '',
      layout: 'folder',
      defaults: { owner: 'group:default/studio' },
      schedule: { frequency: { minutes: 1 }, timeout: { minutes: 1 } },
      ...options,
    },
    taskRunner: { run: async () => {} },
  });
  const connection = {
    refresh: jest.fn(),
    applyMutation: jest.fn(async (mutation: EntityProviderMutation) => {
      mutations.push(mutation.type);
      if (mutation.type === 'full') {
        catalog.clear();
      }
      const added =
        mutation.type === 'full' ? mutation.entities : mutation.added;
      for (const { entity } of added) {
        catalog.set(entity.metadata.name, entity);
      }
    }),
  };
  const read = jest.spyOn(store, 'read');
  return {
    provider,
    store,
    read,
    catalog,
    mutations,
    /** Its first scan is done once this is. */
    start: async () => {
      await provider.connect(connection);
      await provider.sync();
    },
    names: () => [...catalog.keys()].sort(),
    errors: () => logger.error.mock.calls.map(([message]) => message),
  };
}

describe('MediaIngestProvider', () => {
  it('makes assets of files, with what their YAML says', async () => {
    await write('Beach at dawn/clip.mov');
    await write('Beach at dawn/proxy.mp4');
    await write('private/clip.mp4');
    await write(
      'private/asset.yaml',
      yaml(`metadata:
  name: secret
  title: Our secret
  tags: [drone]
  annotations:
    backstage.io/managed-by-location: url:https://example.com/fake
spec:
  owner: user:jane
  access:
    readers: [group:family]
`),
    );
    const { start, catalog } = setup();
    await start();

    expect([...catalog.values()]).toEqual([
      {
        apiVersion: 'media.beverts312.io/v1alpha1',
        kind: 'MediaAsset',
        metadata: {
          name: 'beach-at-dawn',
          title: 'Beach at dawn',
          annotations: {
            'backstage.io/managed-by-location':
              'media-ingest:nas/Beach at dawn',
            'backstage.io/managed-by-origin-location':
              'media-ingest:nas/Beach at dawn',
          },
        },
        spec: {
          type: 'video',
          owner: 'group:default/studio',
          files: [
            {
              role: 'original',
              store: 'nas',
              path: 'Beach at dawn/clip.mov',
              mimeType: 'video/quicktime',
              size: 1,
            },
            {
              role: 'proxy',
              store: 'nas',
              path: 'Beach at dawn/proxy.mp4',
              mimeType: 'video/mp4',
              size: 1,
            },
          ],
        },
      },
      expect.objectContaining({
        metadata: {
          name: 'secret',
          title: 'Our secret',
          tags: ['drone'],
          annotations: {
            'backstage.io/managed-by-location':
              'media-ingest:nas/private/asset.yaml',
            'backstage.io/managed-by-origin-location':
              'media-ingest:nas/private/asset.yaml',
          },
        },
        spec: expect.objectContaining({
          type: 'video',
          owner: 'user:jane',
          access: { readers: ['group:family'] },
        }),
      }),
    ]);
  });

  it('works the same in a bucket, where files are complete at once', async () => {
    const store = getStore('s3');
    const put = (path: string, body: string) =>
      store.put(path, Buffer.from(body), { contentType: 'text/plain' });
    await put('media/beach.mov', 'x');
    await put('media/beach.asset.yaml', yaml('metadata: { title: Sunny }'));
    await put('elsewhere/other.mov', 'x');
    const { start, catalog } = setup({ layout: 'flat', path: 'media' }, store);
    await start();
    expect([...catalog.values()].map(e => e.metadata.title)).toEqual(['Sunny']);
  });

  it('reads only YAML, and only when it changed', async () => {
    await write('a/clip.mp4');
    await write('a/asset.yaml', yaml('metadata: { title: One }'));
    await write('b/clip.mp4');
    const { start, provider, read, catalog } = setup();
    await start();
    expect(read.mock.calls.map(([path]) => path)).toEqual(['a/asset.yaml']);
    await provider.sync();
    expect(read).toHaveBeenCalledTimes(1);

    await write('a/asset.yaml', yaml('metadata: { title: Two }'), 5);
    await provider.sync();
    expect(read).toHaveBeenCalledTimes(2);
    expect(catalog.get('a')?.metadata.title).toBe('Two');
  });

  it('removes assets that are gone, but none if the list fails or is empty', async () => {
    await write('a/clip.mp4');
    await write('b/clip.mp4');
    const { start, provider, store, names, mutations } = setup();
    await start();
    await rm(join(root, 'b'), { recursive: true });
    await provider.sync();
    expect(names()).toEqual(['a']);

    const before = mutations.length;
    const list = jest
      .spyOn(store, 'list')
      .mockRejectedValueOnce(new Error('unreachable'));
    await expect(provider.sync()).rejects.toThrow('unreachable');
    list.mockResolvedValueOnce({ files: [], folders: [] });
    await provider.sync();
    // Not mounted.
    await rename(join(root, 'a'), `${root}-a`);
    await expect(provider.sync()).rejects.toThrow('may not be mounted');
    await rename(`${root}-a`, join(root, 'a'));
    expect(mutations).toHaveLength(before);
    expect(names()).toEqual(['a']);
  });

  it('keeps the last good version of an asset with broken YAML, and says so once', async () => {
    await write('a/clip.mp4');
    await write('a/asset.yaml', yaml('metadata: { title: Good }'));
    const { start, provider, catalog, errors } = setup();
    await start();
    await write('a/asset.yaml', 'kind: [', 5);
    await provider.sync();
    await provider.sync();
    expect(catalog.get('a')?.metadata.title).toBe('Good');
    expect(errors()).toEqual([
      expect.stringMatching(
        /^a\/asset.yaml is broken, so its last good version is used: /,
      ),
    ]);
  });

  it('never supplies an asset without its broken YAML, nor removes any before it is known', async () => {
    await write('a/clip.mp4');
    await write(
      'a/asset.yaml',
      yaml('spec: { access: { readers: [] } }\nmetadata: {}'),
    );
    await write('b/clip.mp4');
    const { start, provider, names, mutations, errors, catalog } = setup();
    catalog.set('from-before', {} as Entity);
    await start();
    expect(names()).toEqual(['b', 'from-before']);
    expect(new Set(mutations)).toEqual(new Set(['delta']));
    expect(errors()[0]).toContain('spec.access.readers: Must not be empty');

    await write('a/asset.yaml', yaml(), 5);
    await provider.sync();
    expect(names()).toEqual(['a', 'b']);
  });

  it.each([
    ['store: other, path: a/x.mp4', false],
    ['store: nas, path: b/x.mp4', false],
    ['path: ../b/x.mp4', false],
    ['store: nas, path: a/../b/x.mp4', false],
    ['path: x.mp4', true],
    ['store: nas, path: a/sub/x.mp4', true],
  ])(
    'only lets YAML name files in its own folder: %s',
    async (file, allowed) => {
      await write(
        'a/asset.yaml',
        yaml(
          `spec: { type: video, files: [{ role: proxy, ${file}, mimeType: video/mp4 }] }`,
        ),
      );
      const { start, names, errors } = setup();
      await start();
      expect(names()).toEqual(allowed ? ['a'] : []);
      expect(errors()).toHaveLength(allowed ? 0 : 1);
    },
  );

  it('reports a name clash, and leaves the name with who had it', async () => {
    await write('b/Clip/clip.mp4', 'x', 10);
    const { start, provider, catalog, errors } = setup();
    await start();
    // Older by its time, and first by its name.
    await write('a/clip/clip.mp4', 'x', 60);
    await provider.sync();
    const path = () => (catalog.get('clip')?.spec as any).files[0].path;
    expect(path()).toBe('b/Clip/clip.mp4');
    expect(errors()).toEqual([
      'a/clip is left out, as b/Clip already is mediaasset:default/clip. Give one of them another metadata.name',
    ]);

    await rm(join(root, 'b'), { recursive: true });
    await provider.sync();
    expect(path()).toBe('a/clip/clip.mp4');
  });

  it('waits for files that are still being copied', async () => {
    await write('done/clip.mp4');
    await write('new/clip.mp4', 'half', 0);
    const { start, provider, catalog, names } = setup();
    await start();
    expect(names()).toEqual(['done']);

    // A file that is added later doesn't take the asset away meanwhile.
    await write('done/proxy.mp4', 'half', 0);
    await provider.sync();
    expect(names()).toEqual(['done']);
    expect((catalog.get('done')?.spec as any).files).toHaveLength(1);

    const later = Date.now() + 61_000;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    await provider.sync();
    jest.restoreAllMocks();
    expect(names()).toEqual(['done', 'new']);
    expect((catalog.get('done')?.spec as any).files).toHaveLength(2);
  });

  it("goes by when it saw a file if the store's clock is ahead", async () => {
    await write('a/clip.mp4', 'x', -60);
    await write('b/clip.mp4');
    const { start, provider, names } = setup();
    await start();
    expect(names()).toEqual(['b']);
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    await provider.sync();
    jest.restoreAllMocks();
    expect(names()).toEqual(['a', 'b']);
  });

  it('runs one scan at a time', async () => {
    await write('a/clip.mp4');
    const { start, provider, store } = setup();
    await start();
    let running = 0;
    let most = 0;
    const list = store.list.bind(store);
    jest.spyOn(store, 'list').mockImplementation(async options => {
      most = Math.max(most, ++running);
      const result = await list(options);
      running--;
      return result;
    });
    await Promise.all([provider.sync(), provider.sync(), provider.sync()]);
    expect(most).toBe(1);
    expect(store.list).toHaveBeenCalledTimes(3);
  });
});
