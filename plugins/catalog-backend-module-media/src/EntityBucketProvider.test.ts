import { mockServices } from '@backstage/backend-test-utils';
import { ServiceUnavailableError } from '@backstage/errors';
import {
  MediaStore,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { Readable } from 'stream';
import { EntityBucketProvider } from './EntityBucketProvider';

const BUCKET = 'resource:default/library';
const yaml = (
  name: string,
  more = '',
) => `apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata: { name: ${name}${more} }
spec:
  type: image
  owner: user:default/jane
  files:
    - { role: original, store: raw, path: ${name}.jpg, mimeType: image/jpeg }
`;

const collectionYaml = (
  name: string,
) => `apiVersion: media.beverts312.io/v1alpha1
kind: MediaCollection
metadata: { name: ${name} }
spec: { owner: user:default/jane }
`;

function setup(files: Record<string, string>) {
  const read = jest.fn(async (path: string) =>
    Readable.from([Buffer.from(files[path])]),
  );
  const store: Partial<MediaStore> = {
    // Pages with one file each.
    list: async ({ folder, recursive, pageToken = '0' } = {}) => {
      expect(['assets', 'collections']).toContain(folder);
      expect(recursive).toBe(true);
      const paths = Object.keys(files)
        .filter(path => path.startsWith(`${folder}/`))
        .sort();
      const index = Number(pageToken);
      return {
        files: paths.slice(index, index + 1).map(path => ({
          path,
          size: files[path].length,
          etag: files[path],
          updated: new Date(),
        })),
        folders: [],
        ...(index + 1 < paths.length && { nextPageToken: String(index + 1) }),
      };
    },
    read,
  };
  const stores = {
    store: jest.fn(async (_: string) => store as MediaStore),
    listStores: async () => [],
    listFilesystems: async () => [],
    getSettings: async () => ({ workflows: {} }),
    listOutputPlaces: async () => [],
  } satisfies MediaStoresService;
  let onEvent = async () => {};
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);
  const applied: Array<{ type: string; names: string[] }> = [];
  const entities: any[] = [];
  /** As after a restart of Backstage. */
  const create = () => {
    const provider = new EntityBucketProvider({
      bucket: BUCKET,
      events: {
        publish: async () => {},
        subscribe: async (options: any) => {
          onEvent = () => options.onEvent({});
        },
      },
      logger,
      stores,
      taskRunner: { run: async () => {} },
    });
    const connection = {
      applyMutation: async (mutation: any) => {
        const added = mutation.entities ?? mutation.added;
        applied.push({
          type: mutation.type,
          names: added.map((d: any) => d.entity.metadata.name),
        });
        entities.splice(0, Infinity, ...added.map((d: any) => d.entity));
      },
      refresh: async () => {},
    };
    return { provider, connection };
  };
  const connect = async () => {
    const { provider, connection } = create();
    await provider.connect(connection);
    return provider;
  };
  return {
    ...{ connect, applied, entities, files, read, stores, store, logger },
    notify: () => onEvent(),
  };
}
const until = async (check: () => boolean) => {
  while (!check()) {
    await new Promise(resolve => setImmediate(resolve));
  }
};

describe('EntityBucketProvider', () => {
  afterEach(() => jest.useRealTimers());

  it('provides the asset of each folder, and reads nothing else', async () => {
    const t = setup({
      'assets/beach/asset.yaml': yaml(
        'beach',
        ", annotations: { 'backstage.io/managed-by-location': 'url:x' }",
      ),
      'assets/beach/thumb.jpg': 'x',
      'assets/beach/more/asset.yaml': yaml('more'),
      'assets/asset.yaml': yaml('asset.yaml'),
      'assets/sky/asset.yaml': yaml('sky'),
    });
    await t.connect();
    await until(() => t.applied.length > 0);
    expect(t.applied).toEqual([{ type: 'full', names: ['beach', 'sky'] }]);
    // The file can't say that it is from somewhere else.
    const location = `media-bucket:${BUCKET}/assets/beach/asset.yaml`;
    expect(t.entities[0].metadata.annotations).toEqual({
      'backstage.io/managed-by-location': location,
      'backstage.io/managed-by-origin-location': location,
    });
    expect(t.read).toHaveBeenCalledTimes(2);
  });

  it('reads changes as soon as it is told, and removes what is gone', async () => {
    const t = setup({ 'assets/beach/asset.yaml': yaml('beach') });
    const provider = await t.connect();
    await provider.sync();
    t.files['assets/sky/asset.yaml'] = yaml('sky');
    t.applied.length = 0;
    await t.notify();
    await until(() => t.applied.length > 0);
    expect(t.applied[0].names).toEqual(['beach', 'sky']);
    expect(t.read).toHaveBeenCalledTimes(2);

    delete t.files['assets/beach/asset.yaml'];
    delete t.files['assets/sky/asset.yaml'];
    await provider.sync();
    expect(t.applied.at(-1)).toEqual({ type: 'full', names: [] });
  });

  it.each([
    ['no YAML', 'a: [', /flow|collection|sequence/i],
    [
      'another kind',
      yaml('sky').replace('MediaAsset', 'User'),
      /must have kind/,
    ],
    ['the name of another one', yaml('beach'), /name of its folder, sky/],
    ['another namespace', yaml('sky', ', namespace: x'), /must be default/],
    ['two entities', `${yaml('sky')}---\n${yaml('sky')}`, /exactly one/],
    ['a mistake', yaml('sky').replace('image', 'picture'), /spec\.type|type/],
  ])('keeps the last good version of one with %s', async (_, text, problem) => {
    const path = 'assets/sky/asset.yaml';
    const t = setup({
      'assets/beach/asset.yaml': yaml('beach'),
      [path]: yaml('sky'),
    });
    const provider = await t.connect();
    await provider.sync();
    t.files[path] = text;
    await provider.sync();
    await provider.sync();
    expect(t.applied.at(-1)).toEqual({ type: 'full', names: ['beach', 'sky'] });
    expect(t.logger.warn.mock.calls.map(([line]) => line)).toEqual([
      expect.stringMatching(problem),
    ]);

    // After a restart its good version is only in the catalog, so nothing is removed.
    t.applied.length = 0;
    const restarted = await t.connect();
    await restarted.sync();
    expect(t.applied.at(-1)).toEqual({ type: 'delta', names: ['beach'] });
    t.files[path] = yaml('sky');
    await restarted.sync();
    expect(t.applied.at(-1)).toEqual({ type: 'full', names: ['beach', 'sky'] });
  });

  it('provides collections too, also with the name of an asset', async () => {
    const t = setup({
      'assets/beach/asset.yaml': yaml('beach'),
      'collections/beach/collection.yaml': collectionYaml('beach'),
      'collections/beach/asset.yaml': yaml('beach'),
      'collections/collection.yaml': collectionYaml('collection.yaml'),
    });
    await (await t.connect()).sync();
    expect(
      t.entities.map(({ kind, metadata }) => [
        kind,
        metadata.name,
        metadata.annotations['backstage.io/managed-by-location'],
      ]),
    ).toEqual([
      ['MediaAsset', 'beach', `media-bucket:${BUCKET}/assets/beach/asset.yaml`],
      [
        'MediaCollection',
        'beach',
        `media-bucket:${BUCKET}/collections/beach/collection.yaml`,
      ],
    ]);
  });

  it.each([
    ['a mistake', collectionYaml('trip').replace('owner', 'ownr'), /ownr/],
    ['an asset', yaml('trip'), /must have kind: MediaCollection/],
  ])(
    'keeps the last good version of a collection with %s, and reads the others',
    async (_, text, problem) => {
      const path = 'collections/trip/collection.yaml';
      const t = setup({
        'assets/beach/asset.yaml': yaml('beach'),
        [path]: collectionYaml('trip'),
      });
      const provider = await t.connect();
      await provider.sync();
      t.files[path] = text;
      t.files['assets/sky/asset.yaml'] = yaml('sky');
      t.files['collections/work/collection.yaml'] = collectionYaml('work');
      await provider.sync();
      expect(t.applied.at(-1)!.type).toBe('full');
      expect([...t.applied.at(-1)!.names].sort()).toEqual([
        'beach',
        'sky',
        'trip',
        'work',
      ]);
      expect(t.logger.warn).toHaveBeenCalledTimes(1);
      expect(t.logger.warn.mock.calls[0][0]).toContain(path);
      expect(t.logger.warn.mock.calls[0][0]).toMatch(problem);
    },
  );

  it('tries again when the catalog is not there yet', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    const t = setup({ 'assets/beach/asset.yaml': yaml('beach') });
    t.stores.store.mockRejectedValueOnce(new ServiceUnavailableError('x'));
    await t.connect();
    await until(() => t.stores.store.mock.calls.length === 1);
    expect(t.applied).toEqual([]);
    for (let i = 0; i < 50 && !t.applied.length; i++) {
      await jest.advanceTimersByTimeAsync(5_000);
      await new Promise(resolve => setImmediate(resolve));
    }
    expect(t.applied).toHaveLength(1);
    expect(t.logger.error).not.toHaveBeenCalled();
  });

  it('changes nothing if the bucket fails or is public', async () => {
    const t = setup({ 'assets/beach/asset.yaml': yaml('beach') });
    const provider = await t.connect();
    await provider.sync();
    t.applied.length = 0;
    t.read.mockRejectedValueOnce(new Error('denied'));
    t.files['assets/sky/asset.yaml'] = yaml('sky');
    await expect(provider.sync()).rejects.toThrow('denied');
    t.stores.store.mockResolvedValueOnce({ ...t.store, isPublic: true } as any);
    await expect(provider.sync()).rejects.toThrow('It is public');
    expect(t.applied).toEqual([]);
  });
});
