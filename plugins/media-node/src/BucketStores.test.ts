import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { createInMemoryStorageService } from '@beverts312/backstage-plugin-storage-node';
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
  const storage = createInMemoryStorageService();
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
      target: { vendor: 'google', bucket: 'acme-raw', path: 'films' },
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
    expect(await stores.listScans()).toEqual({ scans: [], isComplete: true });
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
    ['a bad name', { store: 'My Raw' }, {}, 'spec.media.store: '],
    ['a bad path', { store: 'raw', path: 'a/../b' }, {}, 'spec.media.path: '],
    ['no layout', { store: 'raw', scan: {} }, {}, 'spec.media.scan.layout: '],
    ['public access', { store: 'raw' }, { publicAccess: true }, 'publicAccess'],
    ['no bucket', { store: 'raw' }, { externalId: undefined }, 'externalId'],
    ['a taken name', { store: 'archive' }, {}, 'has a store archive already'],
  ])('refuses a bucket with %s', async (_, media, spec, problem) => {
    const { stores, warnings, connect } = setup([raw(media, spec)], {
      gcs: { buckets: [{ name: 'other' }] },
      media: { stores: [{ name: 'archive', type: 'gcs', bucket: 'other' }] },
    });
    expect((await stores.listScans()).isComplete).toBe(false);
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

  it('gives scans, with the owner of the bucket', async () => {
    const scan = { layout: 'folder', writeTo: { type: 'sidecar' } };
    const { stores } = setup([raw({ store: 'raw', scan })]);
    const { scans, isComplete } = await stores.listScans();
    expect(isComplete).toBe(true);
    expect(scans).toEqual([
      {
        entityRef: 'resource:default/raw',
        storeId: expect.stringContaining('acme-raw'),
        config: {
          ...scan,
          id: 'raw',
          store: 'raw',
          defaults: { owner: 'group:default/studio' },
        },
      },
    ]);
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
});
