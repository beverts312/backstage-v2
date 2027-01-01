import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { createInMemoryStorageService } from '@beverts312/backstage-plugin-storage-node';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createMediaStoresService } from './createMediaStoresService';

const FROM = 'https://github.com/acme/catalog/tree/main/google/';
const entity = (
  name: string,
  spec: object,
  location = `url:${FROM}${name}.yaml`,
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name,
    annotations: { 'backstage.io/managed-by-location': location },
  },
  spec: { type: 'bucket', owner: 'studio', ...spec } as Entity['spec'],
});
const google = { vendor: 'google', externalId: 'acme-raw' };
const raw = (media: object = { store: 'raw' }, spec: object = {}) =>
  entity('raw', { ...google, ...spec, media });

function setup(entities: Entity[], data: any = {}) {
  const config = new ConfigReader({
    ...data,
    media: { buckets: { locations: [FROM] }, ...data.media },
  });
  const logger = mockServices.logger.mock();
  const catalog = catalogServiceMock.mock();
  const fill = (items: Entity[]) => {
    const fake = catalogServiceMock({ entities: items });
    catalog.getEntities.mockImplementation((...args) =>
      fake.getEntities(...args),
    );
    catalog.getEntitiesByRefs.mockImplementation((...args) =>
      fake.getEntitiesByRefs(...args),
    );
  };
  fill(entities);
  const storage = createInMemoryStorageService({ config });
  const connect = jest.spyOn(storage, 'connect');
  const stores = createMediaStoresService({
    config,
    s3: createInMemoryS3Service({ config }),
    gcs: createInMemoryGcsService({ config }),
    catalog: { auth: mockServices.auth(), catalog, storage },
    logger,
  });
  return {
    stores,
    catalog,
    connect,
    storage,
    fill,
    warnings: () => logger.warn.mock.calls.map(([message]) => message),
  };
}

afterEach(() => jest.useRealTimers());

describe('stores from buckets in the catalog', () => {
  it('opens the folder of a bucket on Google Cloud', async () => {
    const { stores, storage } = setup([
      raw({ store: 'raw', path: '/films/' }),
      entity('no-media', google),
    ]);
    expect(await stores.listStores()).toEqual(['raw']);
    const store = await stores.store('raw');
    expect(store).toMatchObject({
      name: 'raw',
      type: 'gcs',
    });
    await store.put('a.txt', Buffer.from('x'), { contentType: 'text/plain' });
    const bucket = await storage.connect({
      vendor: 'google',
      bucket: 'acme-raw',
    });
    expect(await bucket.head('films/a.txt')).toBeDefined();
    // The same one, as it has the lock for writes.
    expect(await stores.store('raw')).toBe(store);
    await expect(stores.store('other')).rejects.toThrow('nor a bucket in the');
  });

  it('gets the account of a bucket on AWS from the catalog', async () => {
    const aws = entity('aws', {
      vendor: 'aws',
      externalId: 'arn:aws:s3:::acme-films',
      account: 'acme-aws',
      region: 'eu-west-1',
      media: { store: 'films' },
    });
    const account = entity('acme-aws', {
      type: 'account',
      vendor: 'aws',
      accountId: '123456789012',
    });
    const { stores, connect } = setup([aws, account]);
    expect((await stores.store('films')).type).toBe('s3');
    expect(connect).toHaveBeenCalledWith({
      vendor: 'aws',
      bucket: 'acme-films',
      accountId: '123456789012',
      region: 'eu-west-1',
    });

    const without = setup([aws]);
    expect(await without.stores.listStores()).toEqual([]);
    expect(without.warnings()).toEqual([
      expect.stringContaining('it needs an account with an accountId'),
    ]);
  });

  it.each([
    ['another repo', 'url:https://github.com/acme/other/tree/main/google/a'],
    ['another branch', 'url:https://github.com/acme/catalog/tree/x/google/a'],
    ['another folder', `url:${FROM}../entities/a.yaml`],
    ['an encoded way out', `url:${FROM}%2e%2e/entities/a.yaml`],
    ['another version', `url:${FROM}a.yaml?ref=x`],
    ['a file', 'file:/google/a.yaml'],
    ['nowhere', ''],
  ])('refuses a bucket from %s', async (_, location) => {
    const { stores, warnings, connect } = setup([
      entity('raw', { ...google, media: { store: 'raw' } }, location),
    ]);
    await expect(stores.store('raw')).rejects.toThrow('is not in media.stores');
    expect(connect).not.toHaveBeenCalled();
    expect(warnings()).toEqual([
      expect.stringContaining("isn't from one of media.buckets.locations"),
    ]);
  });

  it('takes the same file under blob, and local files', async () => {
    const locations = [FROM.replace('tree', 'blob'), '/examples/a.yaml'];
    const media = { store: 'b' };
    const { stores } = setup(
      [raw(), entity('b', { ...google, media }, 'file:/examples/a.yaml')],
      { media: { buckets: { locations } } },
    );
    expect(await stores.listStores()).toEqual(['raw', 'b']);
  });

  it.each([
    ['a typo', { store: 'raw', pth: 'x' }, {}, 'spec.media: '],
    ['only a path', { path: 'films' }, {}, 'spec.media.path: '],
    ['a bad name', { store: 'My Raw' }, {}, 'spec.media.store: '],
    ['a bad path', { store: 'raw', path: 'a/../b' }, {}, 'spec.media.path: '],
    ['public access', { store: 'raw' }, { publicAccess: true }, 'publicAccess'],
    ['no bucket', { store: 'raw' }, { externalId: undefined }, 'externalId'],
    ['a taken name', { store: 'archive' }, {}, 'has a store archive already'],
  ])('refuses a bucket with %s', async (_, media, spec, problem) => {
    const { stores, warnings, connect } = setup([raw(media, spec)], {
      gcs: { buckets: [{ name: 'other' }] },
      media: { stores: [{ name: 'archive', type: 'gcs', bucket: 'other' }] },
    });
    expect(await stores.listStores()).toEqual(['archive']);
    expect(warnings()).toEqual([expect.stringContaining(problem)]);
    expect(connect).not.toHaveBeenCalled();
  });

  it('refuses a bucket that is served to people, and two with one name', async () => {
    const open = setup([raw()], {
      gcs: { buckets: [{ name: 'acme-raw', http: 'authenticated' }] },
    });
    expect(await open.stores.listStores()).toEqual([]);
    expect(open.warnings()[0]).toContain('has http in the app config');

    const media = { store: 'raw' };
    const twice = setup([
      raw(),
      entity('b', { ...google, externalId: 'acme-b', media }),
    ]);
    expect(await twice.stores.listStores()).toEqual([]);
    expect(twice.warnings()).toHaveLength(2);
  });

  it('notices changes, but not that the catalog is down', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    const { stores, catalog, fill, warnings } = setup([raw()]);
    catalog.getEntities.mockRejectedValueOnce(new Error('starting'));
    await expect(stores.store('raw')).rejects.toThrow('starting');
    expect(warnings()).toEqual([]);
    jest.advanceTimersByTime(5_000);
    await stores.store('raw');

    const calls = catalog.getEntities.mock.calls.length;
    await stores.store('raw');
    expect(catalog.getEntities).toHaveBeenCalledTimes(calls);

    jest.advanceTimersByTime(60_000);
    catalog.getEntities.mockRejectedValueOnce(new Error('down'));
    await stores.store('raw');
    expect(warnings()).toEqual([expect.stringContaining('down')]);

    jest.advanceTimersByTime(60_000);
    fill([]);
    await expect(stores.store('raw')).rejects.toThrow('is not in');
  });

  it('never asks the catalog if no location is allowed', async () => {
    const { stores, catalog } = setup([raw()], { media: { buckets: {} } });
    expect(await stores.listStores()).toEqual([]);
    expect(catalog.getEntities).not.toHaveBeenCalled();
  });

  it.each([
    'https://github.com/acme/catalog',
    'https://github.com/acme/catalog/tree/main',
    `${FROM}?x=y`,
  ])('refuses the location %s', location => {
    expect(() =>
      setup([], { media: { buckets: { locations: [location] } } }),
    ).toThrow('has to name a branch');
  });

  it('opens any bucket by its entity ref, and says if it is public', async () => {
    const { stores, warnings, connect } = setup([
      raw({ store: 'raw', path: 'films' }),
      entity('Exports', { ...google, externalId: 'acme-exports' }),
      entity('site', {
        ...google,
        externalId: 'acme-site',
        publicAccess: true,
      }),
      entity('lost', { vendor: 'aws', externalId: 'arn:aws:s3:::acme-lost' }),
      entity('odd', { vendor: 'azure' }),
      entity('theirs', google, 'url:https://github.com/acme/other/tree/x/a'),
    ]);
    // All of it, and not only the folder of its store.
    const whole = await stores.store('resource:default/raw');
    expect(whole).toMatchObject({ type: 'gcs', isPublic: false });
    expect(connect).toHaveBeenLastCalledWith({
      vendor: 'google',
      bucket: 'acme-raw',
    });
    expect(await stores.store('resource:default/exports')).toBeDefined();
    expect(await stores.store('resource:default/site')).toMatchObject({
      isPublic: true,
    });
    for (const [name, problem] of [
      ['lost', 'it needs an account with an accountId'],
      ['odd', 'it needs the vendor aws or google'],
      ['theirs', 'is from one of media.buckets.locations'],
      ['none', 'is from one of media.buckets.locations'],
    ]) {
      await expect(stores.store(`resource:default/${name}`)).rejects.toThrow(
        problem,
      );
    }
    // Only stores with a name are listed, and what is wrong with others isn't logged.
    expect(await stores.listStores()).toEqual(['raw']);
    expect(warnings()).toEqual([]);
  });
});

describe('settings of buckets', () => {
  const RAW = 'resource:default/raw';
  const workflows = { metadata: { automatic: false }, x: { automatic: true } };

  it('are there by entity ref and store name, if there are any', async () => {
    const { stores, warnings } = setup([
      raw({ store: 'raw', workflows }),
      entity('plain', { ...google, media: { store: 'plain' } }),
    ]);
    const settings = { workflows: { metadata: false, x: true } };
    expect(await stores.getSettings('Resource:default/Raw')).toEqual(settings);
    expect(await stores.getSettings('raw')).toEqual(settings);
    for (const other of ['plain', 'resource:default/plain', 'none']) {
      expect(await stores.getSettings(other)).toEqual({ workflows: {} });
    }
    expect(await stores.listStores()).toEqual(['raw', 'plain']);
    expect(warnings()).toEqual([]);
  });

  it('need no store, so a public bucket can have them', async () => {
    const { stores, warnings } = setup([
      raw({ workflows }, { publicAccess: true }),
    ]);
    expect(await stores.listStores()).toEqual([]);
    expect((await stores.getSettings(RAW)).workflows).toHaveProperty('x');
    expect((await stores.store(RAW)).isPublic).toBe(true);
    expect(warnings()).toEqual([]);
  });

  it('do not count from elsewhere', async () => {
    const { stores, warnings } = setup([
      entity('raw', { ...google, media: { workflows } }, 'url:https://x.y/a'),
    ]);
    expect(await stores.getSettings(RAW)).toEqual({ workflows: {} });
    expect(warnings()).toEqual([expect.stringContaining("doesn't count")]);
  });

  it.each([
    [{ metadata: { automatic: 'nope' } }, 'workflows.metadata.automatic: '],
    [{ metadata: { automatc: false } }, 'workflows.metadata: '],
    [{ metadata: null }, 'workflows.metadata: '],
  ])('turn off a workflow with a mistake: %j', async (own, problem) => {
    const { stores, warnings } = setup([
      raw({ store: 'raw', workflows: { ...own, x: { automatic: true } } }),
    ]);
    expect(await stores.getSettings('raw')).toEqual({
      workflows: { metadata: false, x: true },
    });
    expect(warnings()).toEqual([expect.stringContaining(problem)]);
  });

  it.each([
    { workflow: { metadata: { automatic: false } } },
    { workflows: [] },
    'metadata',
  ])('turn off all of them if %j says nothing clear', async media => {
    const { stores, warnings } = setup([raw(media as any)]);
    expect(await stores.getSettings(RAW)).toMatchObject({
      ...{ workflows: {}, hasNoAutomatic: true },
    });
    expect(warnings()).toHaveLength(1);
  });
});

describe('places for what workflows make', () => {
  const RAW = 'resource:default/raw';

  it('are full entity refs and folders', async () => {
    const { stores, warnings } = setup([
      raw({
        store: 'raw',
        thumbnails: { bucket: 'previews', path: '/thumbs/' },
        proxies: { bucket: 'resource:media/Proxies' },
      }),
    ]);
    const thumbnails = { bucket: 'resource:default/previews', path: 'thumbs' };
    const proxies = { bucket: 'resource:media/proxies', path: '' };
    const settings = { workflows: {}, thumbnails, proxies };
    expect(await stores.getSettings(RAW)).toEqual(settings);
    expect(await stores.getSettings('raw')).toEqual(settings);
    expect(await stores.listOutputPlaces()).toEqual(
      expect.arrayContaining([thumbnails, proxies]),
    );
    expect(warnings()).toEqual([]);
  });

  it.each([
    [{ thumbnails: {} }, 'spec.media.thumbnails.bucket: '],
    [{ thumbnails: 'previews' }, 'spec.media.thumbnails: '],
    [{ thumbnails: { bucket: 'a b' } }, 'spec.media.thumbnails.bucket: '],
    [
      { thumbnails: { bucket: 'group:default/x' } },
      'spec.media.thumbnails.bucket: ',
    ],
    [
      { thumbnails: { bucket: 'x', path: 'a/../b' } },
      'spec.media.thumbnails.path: ',
    ],
    [{ thumbnail: { bucket: 'x' } }, 'spec.media: '],
  ])('keep what is wrong with %j', async (media, problem) => {
    const { stores, warnings } = setup([raw(media)]);
    expect((await stores.getSettings(RAW)).thumbnails).toEqual({
      problem: expect.stringContaining(problem),
    });
    expect(await stores.listOutputPlaces()).toEqual([]);
    expect(warnings()).toEqual([expect.stringContaining(problem)]);
  });

  it('can be those of a store in the app config', async () => {
    const store = (more: object, media: object = {}) =>
      setup([], {
        gcs: { buckets: [{ name: 'other' }] },
        media: {
          stores: [{ name: 'archive', type: 'gcs', bucket: 'other', ...more }],
          ...media,
        },
      }).stores;
    const place = { bucket: 'previews', path: 'x' };
    expect(await store({ thumbnails: place }).getSettings('archive')).toEqual({
      workflows: {},
      thumbnails: { bucket: 'resource:default/previews', path: 'x' },
    });
    expect(() => store({ proxies: { path: 'x' } })).toThrow(
      'media.stores[0].proxies.bucket: ',
    );
    expect(() => store({ proxies: place }, { buckets: {} })).toThrow(
      'media.stores[0].proxies: media.buckets.locations has to say',
    );
  });
});

describe('file systems in the catalog', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'media-nas-'));
    writeFileSync(join(root, 'clip.mp4'), 'inside');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('can have settings, if they are from one of the locations', async () => {
    const nas = (name: string, media: object, location?: string) =>
      entity(
        name,
        {
          type: 'filesystem',
          mounts: [{ by: 'component:default/app', path: '/media' }],
          media,
        },
        location,
      );
    const workflows = { proxy: { automatic: false } };
    const { stores, warnings } = setup(
      [
        nas('ours', { workflows, store: 'nas' }),
        nas('theirs', { workflows }, 'url:https://x.y/a'),
      ],
      {
        storage: {
          mounts: {
            entity: 'component:default/app',
            paths: [{ path: '/media', folder: root }],
          },
        },
      },
    );
    expect(await stores.listFilesystems()).toHaveLength(2);
    expect(await stores.listStores()).toEqual([]);
    expect(await stores.getSettings('resource:default/ours')).toEqual({
      workflows: { proxy: false },
    });
    expect(await stores.getSettings('resource:default/theirs')).toEqual({
      workflows: {},
    });
    expect(warnings()).toEqual([
      expect.stringContaining('only buckets can have one'),
      expect.stringContaining("theirs doesn't count"),
    ]);
  });

  it('are stores by their entity ref, if Backstage mounts them', async () => {
    const mount = (name: string, path: string) =>
      entity(
        name,
        { type: 'filesystem', mounts: [{ by: 'component:default/app', path }] },
        'url:https://github.com/acme/other/tree/main/nas.yaml',
      );
    const { stores } = setup([mount('nas', '/media'), mount('etc', '/etc')], {
      media: { buckets: {} },
      storage: {
        mounts: {
          entity: 'component:default/app',
          paths: [{ path: '/media', folder: root }],
        },
      },
    });
    expect(await stores.listStores()).toEqual([]);
    expect(await stores.listFilesystems()).toEqual(['resource:default/nas']);
    const store = await stores.store('resource:default/nas');
    expect(store.type).toBe('file');
    expect(store.signedReadUrl).toBeUndefined();
    expect(await store.head('clip.mp4')).toMatchObject({ size: 6 });
    await expect(stores.store('resource:default/etc')).rejects.toThrow(
      'no file system that is in storage.mounts',
    );
  });
});
