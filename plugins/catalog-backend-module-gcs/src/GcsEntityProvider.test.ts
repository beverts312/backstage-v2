import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import {
  createInMemoryGcsService,
  GCS_OBJECTS_CHANGED_TOPIC,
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
      const subscribe = jest.fn(async (_: any) => {});
      const entityProvider = new GcsEntityProvider({
        events: { subscribe, publish: async () => {} },
        config: readGcsProviderConfigs(config, ['files'])[0],
        gcs: { ...service, listBuckets: () => ['files'] },
        logger,
        taskRunner: { run: async () => {} },
      });
      const applyMutation = jest.fn(async (_: any) => {});
      await entityProvider.connect({ applyMutation, refresh: async () => {} });
      const sync = async (): Promise<string[]> => {
        await entityProvider.sync();
        const [mutation] = applyMutation.mock.lastCall ?? [{}];
        return (mutation.entities ?? []).map(
          (item: { entity: Entity }) => item.entity.metadata.name,
        );
      };
      /** Says that objects changed, and waits for the scan, if there is one. */
      const announce = async (objects: string[], name = 'files') => {
        const scan = jest.spyOn(entityProvider, 'sync');
        await subscribe.mock.calls[0][0].onEvent({
          topic: GCS_OBJECTS_CHANGED_TOPIC,
          eventPayload: { bucket: name, objects },
        });
        await Promise.all(scan.mock.results.map(({ value }) => value));
        const count = scan.mock.calls.length;
        scan.mockRestore();
        return count;
      };
      return { announce, applyMutation, provider: entityProvider, sync };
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

  it('scans when a plugin says that it changed one of its files', async () => {
    const { bucket, connect, put } = setup({ pattern: 'd/*.yaml' });
    await put('d/a.yaml', yaml('API', 'a'));
    await put('d/b.yaml', yaml('API', 'b'));
    const { announce, applyMutation, sync } = await connect();
    await sync();
    const names = () =>
      applyMutation.mock.lastCall![0].entities.map(
        (item: { entity: Entity }) => item.entity.metadata.name,
      );

    await put('d/c.yaml', yaml('API', 'c'));
    expect(await announce(['root/d/c.yaml'], 'other')).toBe(0);
    expect(await announce(['d/c.yaml', 'root/c.yaml'])).toBe(0);
    expect(names()).toEqual(['a', 'b']);
    expect(await announce(['root/d/c.yaml'])).toBe(1);
    expect(names()).toEqual(['a', 'b', 'c']);

    // All are gone, but nobody said so of one of them.
    for (const name of ['a', 'b', 'c']) {
      await bucket.delete(`d/${name}.yaml`);
    }
    await announce(['root/d/a.yaml', 'root/d/b.yaml']);
    expect(names()).toEqual(['a', 'b', 'c']);
    await announce(['root/d/c.yaml']);
    expect(names()).toEqual([]);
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

  /** Names in the last mutation, which has to be of this type. */
  const provided = (applyMutation: jest.Mock, type: 'full' | 'delta') => {
    const [mutation] = applyMutation.mock.lastCall!;
    expect(mutation.type).toBe(type);
    expect(mutation.removed ?? []).toEqual([]);
    return (mutation.entities ?? mutation.added).map(
      (item: { entity: Entity }) =>
        item.entity.metadata.title ?? item.entity.metadata.name,
    );
  };

  it('downloads only what changed', async () => {
    const { bucket, connect, put } = setup();
    for (let i = 0; i < 12; i++) {
      await put(`${i}.yaml`, yaml('API', `api-${i}`));
    }
    let active = 0;
    let most = 0;
    const download = bucket.download.bind(bucket);
    const spy = jest.spyOn(bucket, 'download').mockImplementation(async key => {
      most = Math.max(most, ++active);
      await new Promise(done => setTimeout(done, 1));
      active--;
      return download(key);
    });
    const { applyMutation, sync } = await connect();
    // The one at startup, and one with no changes.
    await sync();
    expect(spy).toHaveBeenCalledTimes(12);
    expect(most).toBe(5);
    expect(provided(applyMutation, 'full')).toHaveLength(12);
    expect(logger.info).toHaveBeenLastCalledWith(
      'Scanned bucket files: 12 files, 0 downloaded, 0 broken, 12 entities',
    );

    spy.mockClear();
    await put('3.yaml', yaml('API', 'api-3', '  title: new\n'));
    await sync();
    expect(spy.mock.calls).toEqual([['3.yaml']]);
    expect(provided(applyMutation, 'full')).toContain('new');
  });

  it.each([
    ['broken YAML', 'a: [1'],
    ['text', 'hello'],
    ['no name', 'apiVersion: a/b\nkind: API\nmetadata: {}\n'],
    ['a valid and an invalid entity', `${yaml('API', 'c')}---\nkind: API\n`],
    ['too many bytes', `${yaml('API', 'c')}#${'x'.repeat(5 * 1024 * 1024)}`],
  ])('uses the last good version of a file with %s', async (_, text) => {
    const { bucket, connect, put } = setup();
    await put('a.yaml', yaml('API', 'a'));
    await put('gone.yaml', yaml('API', 'gone'));
    const { applyMutation, sync } = await connect();
    await sync();

    // The rest is still updated, removals too.
    await put('a.yaml', text);
    await put('b.yaml', yaml('API', 'b'));
    await bucket.delete('gone.yaml');
    await sync();
    expect(provided(applyMutation, 'full')).toEqual(['a', 'b']);

    // A broken file is reported each time, but not downloaded again.
    const download = jest.spyOn(bucket, 'download');
    logger.error.mockClear();
    await sync();
    expect(download).not.toHaveBeenCalled();
    expect(provided(applyMutation, 'full')).toEqual(['a', 'b']);
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringMatching(/^a\.yaml is broken, so its last good version/),
    );

    await put('a.yaml', yaml('API', 'a', '  title: fixed\n'));
    await sync();
    expect(provided(applyMutation, 'full')).toEqual(['fixed', 'b']);
  });

  it('does not download a file that is too big', async () => {
    const { bucket, connect, put } = setup();
    await put('a.yaml', 'x'.repeat(5 * 1024 * 1024 + 1));
    const download = jest.spyOn(bucket, 'download');
    await (await connect()).sync();
    expect(download).not.toHaveBeenCalled();
  });

  it('removes nothing while a file is broken since the start', async () => {
    const { bucket, connect, put } = setup();
    await put('a.yaml', yaml('API', 'a'));
    await put('b.yaml', yaml('API', 'b'));
    await put('bad.yaml', 'a: [1');
    const { applyMutation, sync } = await connect();
    await sync();
    expect(provided(applyMutation, 'delta')).toEqual(['a', 'b']);
    await bucket.delete('b.yaml');
    await sync();
    expect(provided(applyMutation, 'delta')).toEqual(['a']);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/No entity is removed until .*: bad\.yaml$/),
    );

    await put('bad.yaml', yaml('API', 'good'));
    await sync();
    expect(provided(applyMutation, 'full')).toEqual(['a', 'good']);
  });

  it('still removes entities if a new file is broken', async () => {
    const { bucket, connect, put } = setup();
    await put('a.yaml', yaml('API', 'a'));
    await put('b.yaml', yaml('API', 'b'));
    const { applyMutation, sync } = await connect();
    await sync();
    await put('new.yaml', 'a: [1');
    await bucket.delete('b.yaml');
    await sync();
    expect(provided(applyMutation, 'full')).toEqual(['a']);
  });

  it('changes nothing if the bucket cannot be read, and tries again', async () => {
    const { bucket, connect, put } = setup();
    await put('a.yaml', yaml('API', 'a'));
    const { applyMutation, sync } = await connect();
    await sync();
    applyMutation.mockClear();

    jest.spyOn(bucket, 'list').mockRejectedValueOnce(new Error('no list'));
    await expect(sync()).rejects.toThrow('no list');
    await put('b.yaml', yaml('API', 'b'));
    jest.spyOn(bucket, 'download').mockRejectedValueOnce(new Error('no file'));
    await expect(sync()).rejects.toThrow('no file');
    expect(applyMutation).not.toHaveBeenCalled();
    await sync();
    expect(provided(applyMutation, 'full')).toEqual(['a', 'b']);
  });

  it('counts a file deleted between listing and download as deleted', async () => {
    const { bucket, connect, put } = setup();
    await put('a.yaml', yaml('API', 'a'));
    await put('b.yaml', yaml('API', 'b'));
    const { applyMutation, sync } = await connect();
    await sync();
    await put('b.yaml', yaml('API', 'b2'));
    const list = bucket.list.bind(bucket);
    jest.spyOn(bucket, 'list').mockImplementationOnce(async options => {
      const result = await list(options);
      await bucket.delete('b.yaml');
      return result;
    });
    await sync();
    expect(provided(applyMutation, 'full')).toEqual(['a']);
  });

  it('keeps the entities if no file matches', async () => {
    const { bucket, connect, put } = setup();
    await put('a.yaml', yaml('API', 'a'));
    const { applyMutation, sync } = await connect();
    await sync();
    applyMutation.mockClear();
    await bucket.delete('a.yaml');
    await sync();
    expect(applyMutation).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('No file in bucket files matches'),
    );
  });

  it('stops when the scan is aborted', async () => {
    const { connect, put } = setup();
    await put('a.yaml', yaml('API', 'a'));
    const { applyMutation, provider } = await connect();
    await provider.sync();
    applyMutation.mockClear();
    await expect(provider.sync(AbortSignal.abort())).rejects.toThrow(/abort/i);
    expect(applyMutation).not.toHaveBeenCalled();
  });
});
