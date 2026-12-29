import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { Storage } from '@google-cloud/storage';
import { readGcsConfig } from './config';
import { GcsCredentials, readGcsCredentials } from './credentials';
import { BucketHandle, GcsServiceImpl } from './GcsServiceImpl';
import { InMemoryStorage } from './InMemoryStorage';
import { GcsBucket, GcsService, StorageLike } from './types';

function createStorage(options: {
  projectId?: string;
  credentials?: GcsCredentials;
}): StorageLike {
  const { projectId, credentials } = options;
  return new Storage({
    ...(projectId ? { projectId } : {}),
    ...(credentials
      ? {
          credentials: {
            client_email: credentials.clientEmail,
            private_key: credentials.privateKey,
          },
        }
      : {}),
  }) as unknown as StorageLike;
}

/**
 * Creates the service for the buckets in `gcs.buckets`. The Cloud Storage
 * client is made on first use, with `gcs.credentials` or else Application
 * Default Credentials.
 *
 * @public
 */
export function createGcsService(options: {
  config: Config;
  logger?: LoggerService;
}): GcsService {
  const { buckets, projectId: configuredProjectId } = readGcsConfig(
    options.config,
  );
  const credentials = readGcsCredentials(options.config);
  const projectId = configuredProjectId ?? credentials?.projectId;
  let storage: StorageLike | undefined;
  options.logger?.info(
    buckets.length
      ? `GCS buckets enabled: ${buckets.map(b => b.name).join(', ')}`
      : 'No GCS buckets are configured in gcs.buckets',
  );
  return new GcsServiceImpl(buckets, () => {
    storage ??= createStorage({ projectId, credentials });
    return storage;
  });
}

/**
 * A bucket that is not in `gcs.buckets`, for plugins that find out which bucket to use
 * in another way, and so have to check access to it themselves. Without `credentials`
 * it uses Application Default Credentials.
 *
 * @public
 */
export function createGcsBucket(options: {
  name: string;
  projectId?: string;
  credentials?: GcsCredentials;
  /** The largest object a write may create, in bytes. */
  maxBytes?: number;
}): GcsBucket {
  const { name, credentials, maxBytes } = options;
  const projectId = options.projectId ?? credentials?.projectId;
  return new BucketHandle(
    {
      name,
      prefix: '',
      http: 'none',
      ...(maxBytes !== undefined ? { maxBytes } : {}),
    },
    createStorage({ projectId, credentials }).bucket(name),
    '',
  );
}

/**
 * A service that keeps objects in memory, for tests. It follows the same
 * rules as the real one: buckets, prefixes, limits and key checks.
 *
 * @public
 */
export function createInMemoryGcsService(options: {
  config: Config;
}): GcsService {
  const { buckets } = readGcsConfig(options.config);
  const storage = new InMemoryStorage();
  return new GcsServiceImpl(buckets, () => storage);
}
