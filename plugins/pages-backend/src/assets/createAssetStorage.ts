import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { Storage } from '@google-cloud/storage';
import { Knex } from 'knex';
import { AssetStorage, DatabaseAssetStorage } from './AssetStorage';
import { GcsAssetStorage } from './GcsAssetStorage';

/** Where uploaded assets are kept, from `pages.assets.storage`. */
export type AssetStorageConfig =
  | { type: 'database' }
  | { type: 'gcs'; bucket: string; prefix: string; projectId?: string };

/** The default object name prefix in a Cloud Storage bucket. */
export const DEFAULT_GCS_PREFIX = 'pages/assets/';

/** Reads `pages.assets.storage` from config; assets stay in the database by default. */
export function readAssetStorageConfig(config: Config): AssetStorageConfig {
  const storage = config.getOptionalConfig('pages.assets.storage');
  const type = storage?.getOptionalString('type') ?? 'database';
  if (type === 'database') {
    return { type };
  }
  if (type !== 'gcs' || !storage) {
    throw new InputError(
      `Invalid config at pages.assets.storage.type: '${type}' is not 'database' or 'gcs'`,
    );
  }
  const bucket = storage.getOptionalString('gcs.bucket')?.trim();
  if (!bucket) {
    throw new InputError(
      'Invalid config at pages.assets.storage.gcs.bucket: required when the storage type is gcs',
    );
  }
  // Object names have no leading slash; a prefix ends in one, so it acts as
  // a folder. Config cannot be empty, so `/` means the bucket root.
  const prefix = (storage.getOptionalString('gcs.prefix') ?? DEFAULT_GCS_PREFIX)
    .trim()
    .replace(/^\/+/, '');
  const projectId = storage.getOptionalString('gcs.projectId')?.trim();
  return {
    type,
    bucket,
    prefix: prefix === '' || prefix.endsWith('/') ? prefix : `${prefix}/`,
    ...(projectId ? { projectId } : {}),
  };
}

/**
 * Creates the asset storage the config asks for. Cloud Storage is reached with
 * Application Default Credentials, such as Workload Identity on GKE, a service
 * account on the host or `GOOGLE_APPLICATION_CREDENTIALS`.
 */
export function createAssetStorage(options: {
  config: Config;
  knex: Knex;
}): AssetStorage {
  const storage = readAssetStorageConfig(options.config);
  if (storage.type === 'gcs') {
    const client = new Storage(
      storage.projectId ? { projectId: storage.projectId } : {},
    );
    return new GcsAssetStorage(client.bucket(storage.bucket), storage.prefix);
  }
  return new DatabaseAssetStorage(options.knex);
}
