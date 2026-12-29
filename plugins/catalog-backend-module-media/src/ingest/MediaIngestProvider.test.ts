import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { EntityProviderMutation } from '@backstage/plugin-catalog-node';
import {
  DefaultEventsService,
  EventsService,
} from '@backstage/plugin-events-node';
import {
  commitToBaseBranch,
  getBranchSha,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import { FakeGithub } from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import {
  MEDIA_YAML_CHANGED_TOPIC,
  MediaStore,
  createMediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  utimes,
  writeFile,
} from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { IngestConfig } from './config';
import { GitWriter } from './GitWriter';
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

async function getStore(type: 'file' | 's3' = 'file'): Promise<MediaStore> {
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

async function setup(
  options: Partial<IngestConfig> = {},
  givenStore?: MediaStore,
  others: {
    yamlStore?: MediaStore;
    git?: GitWriter;
    events?: EventsService;
  } = {},
) {
  const store = givenStore ?? (await getStore());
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
    ...others,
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

describe('an edit in Backstage', () => {
  const PATH = 'clip/asset.yaml';

  async function startWithEvents() {
    await write('clip/clip.mp4');
    const events = DefaultEventsService.create({
      logger: mockServices.logger.mock(),
    });
    const context = await setup(
      { writeTo: { type: 'sidecar' } },
      await getStore(),
      {
        events,
      },
    );
    await context.start();
    await context.provider.sync();
    const { store, catalog, provider } = context;
    const title = () => catalog.get('clip')?.metadata.title;
    expect(title()).toBe('clip');
    return {
      ...context,
      title,
      edit: async (next: string) => {
        const text = await readFile(join(root, PATH), 'utf8');
        const { etag } = await store.put(
          PATH,
          Buffer.from(text.replace(/title: .*/, `title: ${next}`)),
          { contentType: 'application/yaml' },
        );
        return etag;
      },
      tell: async (etag: string, scanId = 'nas') => {
        await events.publish({
          topic: MEDIA_YAML_CHANGED_TOPIC,
          eventPayload: { scanId, store: 'nas', path: PATH, etag },
        });
      },
      settle: () => provider.sync(),
    };
  }

  it('is in the catalog at once', async () => {
    const { edit, tell, settle, title } = await startWithEvents();
    const etag = await edit('Mine');
    // It can't know yet that someone isn't still copying it there.
    await settle();
    expect(title()).toBe('clip');
    await tell(etag, 'another-scan');
    await settle();
    expect(title()).toBe('clip');
    await tell(etag);
    await settle();
    expect(title()).toBe('Mine');
  });

  it('is not missed when it comes during a scan', async () => {
    const { store, edit, tell, settle, title } = await startWithEvents();
    const list = store.list.bind(store);
    let edited = false;
    jest.spyOn(store, 'list').mockImplementation(async options => {
      // The list is from just before the edit.
      const page = await list(options);
      if (!edited) {
        edited = true;
        await tell(await edit('Mine'));
      }
      return page;
    });
    await settle();
    await settle();
    expect(edited).toBe(true);
    expect(title()).toBe('Mine');
  });

  it('puts the place of its YAML in the catalog, also when that is new', async () => {
    await write('clip/clip.mp4');
    const { catalog, provider, start } = await setup({
      writeTo: { type: 'sidecar' },
    });
    await start();
    const location = () =>
      catalog.get('clip')?.metadata.annotations?.[
        'backstage.io/managed-by-location'
      ];
    expect(location()).toBe(`media-ingest:nas/${PATH}`);
    await provider.sync();
    expect(location()).toBe(`media-ingest:nas/${PATH}`);
  });
});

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
    const { start, catalog } = await setup();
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
    const store = await getStore('s3');
    const put = (path: string, body: string) =>
      store.put(path, Buffer.from(body), { contentType: 'text/plain' });
    await put('media/beach.mov', 'x');
    await put('media/beach.asset.yaml', yaml('metadata: { title: Sunny }'));
    await put('elsewhere/other.mov', 'x');
    const { start, catalog } = await setup(
      { layout: 'flat', path: 'media' },
      store,
    );
    await start();
    expect([...catalog.values()].map(e => e.metadata.title)).toEqual(['Sunny']);
  });

  it('reads only YAML, and only when it changed', async () => {
    await write('a/clip.mp4');
    await write('a/asset.yaml', yaml('metadata: { title: One }'));
    await write('b/clip.mp4');
    const { start, provider, read, catalog } = await setup();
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
    const { start, provider, store, names, mutations } = await setup();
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
    const { start, provider, catalog, errors } = await setup();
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
    const { start, provider, names, mutations, errors, catalog } =
      await setup();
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
      const { start, names, errors } = await setup();
      await start();
      expect(names()).toEqual(allowed ? ['a'] : []);
      expect(errors()).toHaveLength(allowed ? 0 : 1);
    },
  );

  it('reports a name clash, and leaves the name with who had it', async () => {
    await write('b/Clip/clip.mp4', 'x', 10);
    const { start, provider, catalog, errors } = await setup();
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
    const { start, provider, catalog, names } = await setup();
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
    const { start, provider, names } = await setup();
    await start();
    expect(names()).toEqual(['b']);
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    await provider.sync();
    jest.restoreAllMocks();
    expect(names()).toEqual(['a', 'b']);
  });

  it('runs one scan at a time', async () => {
    await write('a/clip.mp4');
    const { start, provider, store } = await setup();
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

const text = (path: string) => readFile(join(root, path), 'utf8');
/** As someone does in an editor, some time ago. */
const edit = async (path: string, change: (old: string) => string) =>
  write(path, change(await text(path)), 5);

describe('writing YAML beside the files', () => {
  const sidecar = { writeTo: { type: 'sidecar' as const } };

  it('writes new assets, and reads them again without a change', async () => {
    await write('Beach/clip.mov');
    await write('Beach/proxies/small.mp4');
    const { start, provider, catalog, mutations } = await setup({
      ...sidecar,
      defaults: {
        owner: 'group:default/studio',
        access: { readers: ['group:default/family'] },
      },
    });
    await start();
    expect(await text('Beach/asset.yaml'))
      .toBe(`apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata:
  name: beach
  title: Beach
  annotations:
    media.beverts312.io/scan: nas/Beach
spec:
  type: video
  owner: group:default/studio
  access:
    readers:
      - group:default/family
  files:
    - role: original
      path: clip.mov
      mimeType: video/quicktime
      size: 1
    - role: proxy
      path: proxies/small.mp4
      mimeType: video/mp4
      size: 1
`);
    const { spec } = catalog.get('beach')!;
    const before = await text('Beach/asset.yaml');
    const count = mutations.length;
    await provider.sync();
    await provider.sync();
    expect(mutations).toHaveLength(count + 2);
    expect(catalog.get('beach')!.spec).toEqual(spec);
    expect(await text('Beach/asset.yaml')).toBe(before);
    // Another process, with an empty catalog and other defaults.
    await edit('Beach/asset.yaml', old => old);
    const second = await setup(sidecar);
    await second.start();
    expect(second.catalog.get('beach')!.spec).toEqual(spec);
  });

  it('keeps edits, comments and unknown fields when the files change', async () => {
    await write('Beach/clip.mov');
    await write('Beach/old.jpg');
    const { start, provider, catalog, errors } = await setup(sidecar);
    await start();
    await edit('Beach/asset.yaml', old =>
      old
        .replace('title: Beach', "title: 'Sunny beach' # was Beach")
        .replace('metadata:', 'x-note: mine\nmetadata:\n  tags: [drone]')
        .replace('role: original', 'label: Camera A\n      role: original')
        .replace('spec:', '# Ask Jane first\nspec:'),
    );
    await rm(join(root, 'Beach/old.jpg'));
    await write('Beach/clip.mov', 'longer');
    await write('Beach/proxy.mp4');
    await provider.sync();

    const now = await text('Beach/asset.yaml');
    expect(now).toContain("title: 'Sunny beach' # was Beach");
    expect(now).toContain('x-note: mine');
    expect(now).toContain('# Ask Jane first');
    expect(now).not.toContain('old.jpg');
    expect(catalog.get('beach')).toMatchObject({
      metadata: { title: 'Sunny beach', tags: ['drone'] },
      spec: {
        files: [
          { role: 'original', label: 'Camera A', size: 6 },
          { role: 'proxy', path: 'Beach/proxy.mp4' },
        ],
      },
    });
    expect(errors()).toEqual([]);
  });

  it("doesn't put back defaults that someone took out", async () => {
    await write('a/clip.mov');
    const { start, provider, catalog } = await setup({
      ...sidecar,
      defaults: {
        owner: 'group:default/studio',
        access: { readers: ['group:default/family'] },
      },
    });
    await start();
    await edit('a/asset.yaml', old => old.replace(/ {2}access:\n.*\n.*\n/, ''));
    await provider.sync();
    expect(catalog.get('a')!.spec).not.toHaveProperty('access');
  });

  it("doesn't change YAML that it didn't write", async () => {
    const mine = yaml(
      'metadata: { title: Mine }\nspec: { files: [{ role: original, path: clip.mov, mimeType: video/quicktime }] }\n',
    );
    await write('a/clip.mov');
    await write('a/proxy.mp4');
    await write('a/asset.yaml', mine);
    const { start, catalog } = await setup(sidecar);
    await start();
    expect(await text('a/asset.yaml')).toBe(mine);
    expect((catalog.get('a')!.spec as any).files).toHaveLength(1);
  });

  it("doesn't write over a change that is made during a scan", async () => {
    await write('a/clip.mov');
    const { start, provider, store, catalog, errors } = await setup(sidecar);
    await start();
    await write('a/proxy.mp4');
    const put = store.put.bind(store);
    jest.spyOn(store, 'put').mockImplementationOnce(async (...args) => {
      await edit('a/asset.yaml', old => old.replace('title: a', 'title: B'));
      return put(...args);
    });
    await provider.sync();
    expect(await text('a/asset.yaml')).toContain('title: B');
    expect(await text('a/asset.yaml')).not.toContain('proxy.mp4');

    await provider.sync();
    expect(await text('a/asset.yaml')).toContain('title: B');
    expect(await text('a/asset.yaml')).toContain('proxy.mp4');
    expect(catalog.get('a')!.metadata.title).toBe('B');
    expect(errors()).toEqual([]);
  });

  it('supplies an asset that it could not write, and says so once', async () => {
    await write('a/clip.mov');
    const { start, provider, store, names, errors } = await setup(sidecar);
    jest.spyOn(store, 'put').mockRejectedValue(new Error('disk full'));
    await start();
    await provider.sync();
    expect(names()).toEqual(['a']);
    expect(errors()).toEqual(['Could not write a/asset.yaml: disk full']);
  });

  it('leaves out an asset whose files are gone, but keeps its YAML', async () => {
    await write('a/clip.mov');
    await write('b/clip.mov');
    const { start, provider, names } = await setup(sidecar);
    await start();
    await rename(join(root, 'a/clip.mov'), `${root}-clip`);
    await provider.sync();
    expect(names()).toEqual(['b']);
    expect(await text('a/asset.yaml')).toContain('name: a');
    await rename(`${root}-clip`, join(root, 'a/clip.mov'));
    await provider.sync();
    expect(names()).toEqual(['a', 'b']);
  });

  it("doesn't write one that is left out because of its name", async () => {
    await write('x/clip/a.mov', 'x', 60);
    await write('y/clip/a.mov');
    await (await setup(sidecar)).start();
    await expect(text('x/clip/asset.yaml')).resolves.toContain('name: clip');
    await expect(text('y/clip/asset.yaml')).rejects.toThrow('ENOENT');
  });
});

describe('writing YAML to another store', () => {
  const options = {
    layout: 'flat' as const,
    path: 'in',
    writeTo: { type: 'store' as const, store: 'nas', path: 'yaml' },
  };
  const readAll = async (store: MediaStore, path: string) => {
    const chunks: Buffer[] = [];
    for await (const chunk of await store.read(path)) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString();
  };

  it('writes and reads it there, and starts from YAML beside the files', async () => {
    await write('in/2026/beach.mov');
    await write(
      'in/2026/beach.asset.yaml',
      yaml(
        'metadata: { title: Sunny }\nspec: { access: { readers: [group:family] } }',
      ),
    );
    const yamlStore = await getStore('s3');
    const { start, provider, catalog } = await setup(options, undefined, {
      yamlStore,
    });
    await start();
    const path = 'yaml/2026/beach.asset.yaml';
    const written = await readAll(yamlStore, path);
    expect(written).toContain('title: Sunny');
    expect(written).toContain('group:family');
    expect(written).toContain('path: in/2026/beach.mov');

    await yamlStore.put(path, Buffer.from(written.replace('Sunny', 'Rainy')), {
      contentType: 'application/yaml',
    });
    await provider.sync();
    expect(catalog.get('beach')).toMatchObject({
      metadata: { title: 'Rainy' },
      spec: { access: { readers: ['group:family'] } },
    });
  });

  it('changes nothing if all the YAML is gone', async () => {
    await write('in/beach.mov');
    const yamlStore = await getStore('s3');
    const { start, provider, names } = await setup(options, undefined, {
      yamlStore,
    });
    await start();
    await provider.sync();
    jest
      .spyOn(yamlStore, 'list')
      .mockResolvedValueOnce({ files: [], folders: [] });
    await expect(provider.sync()).rejects.toThrow('is gone');
    expect(names()).toEqual(['beach']);
  });
});

describe('writing YAML to a repo', () => {
  const repo = { owner: 'o', name: 'r', branch: 'main', path: 'media' };
  const target = { type: 'git' as const, url: 'https://github.com/o/r', repo };
  async function setupGit(files: Record<string, string> = { 'README.md': '' }) {
    const github = new FakeGithub(files);
    const request = jest.spyOn(github, 'request');
    const config: IngestConfig = {
      id: 'nas',
      store: 'nas',
      path: '',
      layout: 'folder',
      defaults: { owner: 'group:default/studio' },
      schedule: { frequency: { minutes: 1 }, timeout: { minutes: 1 } },
      writeTo: target,
    };
    const git = new GitWriter({
      config,
      target,
      createClient: async () => github,
      logger: mockServices.logger.mock(),
    });
    const commits = () =>
      request.mock.calls.filter(([route]) => /POST .*commits/.test(route));
    /** As someone does on GitHub. */
    const change = async (path: string, content: string) =>
      commitToBaseBranch({
        client: github,
        repo,
        baseSha: await getBranchSha({ client: github, repo }),
        changes: [{ path, content }],
        message: 'x',
      });
    return {
      ...(await setup(config, undefined, { git })),
      github,
      request,
      commits,
      change,
    };
  }

  it('makes one commit for all files, and none if nothing changed', async () => {
    await write('a/clip.mov');
    await write('sub/b/clip.mov');
    const { start, provider, github, commits, request, mutations, names } =
      await setupGit();
    await start();
    expect(commits()).toHaveLength(1);
    const files = github.filesOn('main');
    expect(Object.keys(files).sort()).toEqual([
      'README.md',
      'media/a.yaml',
      'media/sub/b.yaml',
    ]);
    expect(files['media/a.yaml']).toContain('store: nas');
    // The catalog reads them from the repo.
    expect(new Set(mutations)).toEqual(new Set(['full']));
    expect(names()).toEqual([]);

    request.mockClear();
    await provider.sync();
    expect(commits()).toHaveLength(0);
    // Only whether the branch has moved on.
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('keeps edits, also in a file that was moved', async () => {
    await write('a/clip.mov');
    const { start, provider, github, change } = await setupGit();
    await start();
    const moved = github
      .filesOn('main')
      ['media/a.yaml'].replace('title: a', 'title: Mine # edited');
    await commitToBaseBranch({
      client: github,
      repo,
      baseSha: await getBranchSha({ client: github, repo }),
      changes: [
        { path: 'media/a.yaml', content: null },
        { path: 'media/films/mine.yaml', content: moved },
      ],
      message: 'x',
    });
    await change('other.txt', 'x');
    await write('a/proxy.mp4');
    await provider.sync();
    const files = github.filesOn('main');
    expect(files).not.toHaveProperty(['media/a.yaml']);
    expect(files['media/films/mine.yaml']).toContain('title: Mine # edited');
    expect(files['media/films/mine.yaml']).toContain('a/proxy.mp4');
  });

  it('starts again if the repo changes meanwhile', async () => {
    await write('a/clip.mov');
    const { start, provider, github, change, request } = await setupGit();
    await start();
    await write('a/proxy.mp4');
    const original = FakeGithub.prototype.request.bind(github);
    let raced = false;
    request.mockImplementation(async (route, params) => {
      if (!raced && route.startsWith('PATCH')) {
        raced = true;
        const old = github.filesOn('main')['media/a.yaml'];
        await change('media/a.yaml', old.replace('title: a', 'title: Theirs'));
      }
      return original(route, params);
    });
    await provider.sync();
    expect(raced).toBe(true);
    const now = github.filesOn('main')['media/a.yaml'];
    expect(now).toContain('title: Theirs');
    expect(now).toContain('a/proxy.mp4');
  });

  it('leaves alone what it cannot be sure about', async () => {
    await write('a/clip.mov');
    await write('b/clip.mov');
    await write('c/clip.mov');
    const taken = yaml('metadata: { name: b }\n');
    const files = {
      'media/x.yaml': 'media.beverts312.io/scan: nas/a\nbad: [',
      'media/y.yaml': taken,
      'media/c.yaml': 'kind: Other',
    };
    const { start, github, commits, errors } = await setupGit(files);
    await start();
    expect(commits()).toHaveLength(0);
    expect(github.filesOn('main')).toEqual(files);
    expect(errors()).toEqual([
      expect.stringContaining('media/x.yaml in the repo is not valid YAML'),
      expect.stringContaining('media/y.yaml in the repo already is'),
      expect.stringContaining("media/c.yaml is in the repo, but isn't about"),
    ]);
  });
});
