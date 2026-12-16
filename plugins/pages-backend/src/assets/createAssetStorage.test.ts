import { ConfigReader } from '@backstage/config';
import { Knex } from 'knex';
import { DatabaseAssetStorage } from './AssetStorage';
import {
  DEFAULT_GCS_PREFIX,
  createAssetStorage,
  readAssetStorageConfig,
} from './createAssetStorage';
import { GcsAssetStorage } from './GcsAssetStorage';

const storage = (value: object) =>
  new ConfigReader({ pages: { assets: { storage: value } } });

describe('readAssetStorageConfig', () => {
  it('keeps assets in the database by default', () => {
    expect(readAssetStorageConfig(new ConfigReader({}))).toEqual({
      type: 'database',
    });
    expect(readAssetStorageConfig(storage({ type: 'database' }))).toEqual({
      type: 'database',
    });
  });

  it('reads a bucket, with the default prefix', () => {
    expect(
      readAssetStorageConfig(storage({ type: 'gcs', gcs: { bucket: 'b' } })),
    ).toEqual({ type: 'gcs', bucket: 'b', prefix: DEFAULT_GCS_PREFIX });
  });

  it('reads the project, and tidies the prefix', () => {
    expect(
      readAssetStorageConfig(
        storage({
          type: 'gcs',
          gcs: { bucket: ' b ', prefix: '/wiki/files', projectId: 'p' },
        }),
      ),
    ).toEqual({
      type: 'gcs',
      bucket: 'b',
      prefix: 'wiki/files/',
      projectId: 'p',
    });
  });

  it('uses the bucket root for a prefix of /', () => {
    expect(
      readAssetStorageConfig(
        storage({ type: 'gcs', gcs: { bucket: 'b', prefix: '/' } }),
      ),
    ).toMatchObject({ prefix: '' });
  });

  it('needs a bucket for gcs', () => {
    expect(() => readAssetStorageConfig(storage({ type: 'gcs' }))).toThrow(
      /pages\.assets\.storage\.gcs\.bucket/,
    );
  });

  it('rejects other types', () => {
    expect(() => readAssetStorageConfig(storage({ type: 's3' }))).toThrow(
      /pages\.assets\.storage\.type/,
    );
  });
});

describe('createAssetStorage', () => {
  const knex = {} as Knex;

  it('creates the storage the config asks for', () => {
    expect(
      createAssetStorage({ config: new ConfigReader({}), knex }),
    ).toBeInstanceOf(DatabaseAssetStorage);
    expect(
      createAssetStorage({
        config: storage({ type: 'gcs', gcs: { bucket: 'b' } }),
        knex,
      }),
    ).toBeInstanceOf(GcsAssetStorage);
  });
});
