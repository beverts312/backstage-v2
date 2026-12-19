import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { Storage } from '@google-cloud/storage';
import { readGcsConfig } from './config';
import { GcsServiceImpl } from './GcsServiceImpl';
import { InMemoryStorage } from './InMemoryStorage';
import { GcsService, StorageLike } from './types';

/**
 * Creates the service for the buckets in `gcs.buckets`. The Cloud Storage
 * client is made on first use, with Application Default Credentials.
 *
 * @public
 */
export function createGcsService(options: {
  config: Config;
  logger?: LoggerService;
}): GcsService {
  const { buckets, projectId } = readGcsConfig(options.config);
  let storage: StorageLike | undefined;
  options.logger?.info(
    buckets.length
      ? `GCS buckets enabled: ${buckets.map(b => b.name).join(', ')}`
      : 'No GCS buckets are configured in gcs.buckets',
  );
  return new GcsServiceImpl(buckets, () => {
    storage ??= new Storage(
      projectId ? { projectId } : {},
    ) as unknown as StorageLike;
    return storage;
  });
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
