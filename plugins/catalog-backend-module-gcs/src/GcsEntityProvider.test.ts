import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import {
  createInMemoryGcsService,
  GcsBucket,
} from '@beverts312/backstage-plugin-gcs-node';
import { readGcsProviderConfigs } from './config';
import { fixedFolder } from './files';
import { GcsEntityProvider } from './GcsEntityProvider';

const yaml = (kind: string, name: string, more = '') =>
  `apiVersion: backstage.io/v1alpha1\nkind: ${kind}\nmetadata:\n  name: ${name}\n${more}`;

describe('GcsEntityProvider', () => {
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);
  beforeEach(() => jest.clearAllMocks());

  function setup(provider: object = {}) {
    const config = new ConfigReader({
      gcs: { buckets: [{ name: 'files', prefix: 'root' }] },
      catalog: { providers: { gcs: { x: { bucket: 'files', ...provider } } } },
    });
    const gcs = createInMemoryGcsService({ config });
    const bucket = gcs.bucket('files');
    const put = (key: string, text: string) =>
      bucket.put(key, Buffer.from(text), { contentType: 'text/yaml' });
    const connect = async () => {
      // The same handle, so that tests can make its methods fail.
      const service = { ...gcs, bucket: (): GcsBucket => bucket };
      const entityProvider = new GcsEntityProvider({
        config: readGcsProviderConfigs(config, ['files'])[0],
        gcs: { ...service, listBuckets: () => ['files'] },
        logger,
        taskRunner: { run: async () => {} },
      });
      const applyMutation = jest.fn(async (_: any) => {});
      await entityProvider.connect({ applyMutation, refresh: async () => {} });
      const sync = async () => {
        await entityProvider.sync();
        return applyMutation.mock.lastCall![0].entities.map(
          (item: { entity: Entity }) => item.entity.metadata.name,
        );
      };
      return { applyMutation, sync };
    };
    return { bucket, connect, put };
  }

  it.each([
    [undefined, ['a', 'b', 'c']],
    ['*.yaml', ['a']],
    ['d/**/*.yaml', ['c']],
    ['{d,z}/*.yml', ['b']],
    ['d/e/c.yaml', ['c']],
  ])('reads the files that match %s', async (pattern, names) => {
    const { connect, put } = setup(pattern ? { pattern } : {});
    await put('a.yaml', yaml('API', 'a'));
    await put('d/b.yml', yaml('API', 'b'));
    await put('d/e/c.yaml', yaml('API', 'c'));
    await put('d/readme.md', 'not: [yaml');
    const { sync } = await connect();
    await expect(sync()).resolves.toEqual(names);
  });

  it('lists only the fixed part of a pattern', () => {
    expect(fixedFolder('a/b/**/*.yaml')).toBe('a/b');
    expect(fixedFolder('a/{b,c}/d/x.yaml')).toBe('a');
    expect(fixedFolder('a/x.yaml')).toBe('a');
    expect(fixedFolder('*.yaml')).toBe('');
  });

  it('reads several entities in a file, and says where they are', async () => {
    const { connect, put } = setup();
    const fake = `  annotations:
    backstage.io/managed-by-location: url:https://example.com
    example.com/x: y
`;
    await put(
      'my dir/a#1.yaml',
      `${yaml('API', 'a', fake)}---\n${yaml('System', 'b')}---\n`,
    );
    const { applyMutation, sync } = await connect();
    await expect(sync()).resolves.toEqual(['a', 'b']);

    const url =
      'url:https://storage.cloud.google.com/files/root/my%20dir/a%231.yaml';
    const [mutation] = applyMutation.mock.lastCall!;
    expect(mutation.type).toBe('full');
    expect(mutation.entities[0].locationKey).toBe('gcs-provider:x');
    expect(mutation.entities[0].entity.metadata.annotations).toEqual({
      'backstage.io/managed-by-location': url,
      'backstage.io/managed-by-origin-location': url,
      'example.com/x': 'y',
    });
  });

  it('leaves out what is not allowed', async () => {
    const database = 'spec:\n  type: Database\n';
    const files = async (put: (key: string, text: string) => unknown) => {
      await put('1.yaml', yaml('User', 'user'));
      await put('2.yaml', yaml('Location', 'location'));
      await put('3.yaml', yaml('Resource', 'db', database));
      await put('4.yaml', yaml('Resource', 'other'));
    };
    const byDefault = setup();
    await files(byDefault.put);
    await expect((await byDefault.connect()).sync()).resolves.toEqual([
      'db',
      'other',
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('user:default/user in 1.yaml'),
    );

    const listed = setup({
      allow: ['user', { kind: 'Resource', 'spec.type': 'database' }],
    });
    await files(listed.put);
    await expect((await listed.connect()).sync()).resolves.toEqual([
      'user',
      'db',
    ]);
  });

  it('uses the first of two files with the same entity', async () => {
    const { connect, put } = setup();
    await put('b.yaml', yaml('api', 'Same', '  title: second\n'));
    await put('a.yaml', yaml('API', 'same', '  title: first\n'));
    const { applyMutation, sync } = await connect();
    await expect(sync()).resolves.toEqual(['same']);
    expect(
      applyMutation.mock.lastCall![0].entities[0].entity.metadata.title,
    ).toBe('first');
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/in b\.yaml, as it is already in a\.yaml/),
    );
  });

  it.each([
    ['broken YAML', 'a: [1'],
    ['text', 'hello'],
    ['no name', 'apiVersion: a/b\nkind: API\nmetadata: {}\n'],
    ['a valid and an invalid entity', `${yaml('API', 'b')}---\nkind: API\n`],
  ])('changes nothing for a file with %s', async (_, text) => {
    const { connect, put } = setup();
    await put('a.yaml', yaml('API', 'a'));
    const { applyMutation, sync } = await connect();
    await sync();
    applyMutation.mockClear();
    await put('bad.yaml', text);
    await expect(sync()).rejects.toThrow('1 of 2 files');
    expect(applyMutation).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('bad.yaml'),
    );
  });

  it('changes nothing if the bucket cannot be read, and tries again', async () => {
    const { bucket, connect, put } = setup();
    await put('a.yaml', yaml('API', 'a'));
    const { applyMutation, sync } = await connect();
    await sync();
    applyMutation.mockClear();

    jest.spyOn(bucket, 'list').mockRejectedValueOnce(new Error('no list'));
    await expect(sync()).rejects.toThrow('no list');
    jest.spyOn(bucket, 'download').mockRejectedValueOnce(new Error('no file'));
    await expect(sync()).rejects.toThrow('no file');
    expect(applyMutation).not.toHaveBeenCalled();
    await expect(sync()).resolves.toEqual(['a']);
  });

  it('keeps the entities if no file matches', async () => {
    const { bucket, connect, put } = setup();
    await put('a.yaml', yaml('API', 'a'));
    const { applyMutation, sync } = await connect();
    await sync();
    applyMutation.mockClear();
    await bucket.delete('a.yaml');
    await sync().catch(() => {});
    expect(applyMutation).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('No file in bucket files matches'),
    );
  });
});
