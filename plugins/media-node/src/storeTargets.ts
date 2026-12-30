import { Config } from '@backstage/config';
import { readGcsConfig } from '@beverts312/backstage-plugin-gcs-node';
import { readS3Config } from '@beverts312/backstage-plugin-s3-node';
import { StorageVendor } from '@beverts312/backstage-plugin-storage-common';
import { readMediaStoresConfig } from './config';
import { MediaStoreType } from './types';

/** Where a store in `media.stores` has its files. @public */
export interface MediaStoreLocation {
  type: MediaStoreType;
  /** Undefined for a folder, and for an S3 bucket that isn't at AWS, such as Wasabi. */
  vendor?: StorageVendor;
  bucket?: string;
  region?: string;
  /** The endpoint of an S3 bucket that isn't at AWS. */
  endpoint?: string;
  /** The folder in the bucket. Empty, or ending in `/`. */
  prefix: string;
}

/**
 * Where the stores in `media.stores` have their files, by their names.
 *
 * @public
 */
export function readMediaStoreLocations(
  config: Config,
): Map<string, MediaStoreLocation> {
  const s3 = readS3Config(config);
  const gcs = readGcsConfig(config);
  return new Map(
    readMediaStoresConfig(config).map((store): [string, MediaStoreLocation] => {
      const { name, type } = store;
      if (type === 'file') {
        return [name, { type, prefix: '' }];
      }
      const { bucket } = store;
      if (type === 'gcs') {
        const { prefix = '' } = gcs.buckets.find(b => b.name === bucket) ?? {};
        return [name, { type, vendor: 'google', bucket, prefix }];
      }
      const settings = s3.buckets.find(b => b.name === bucket);
      const endpoint = settings?.endpoint ?? s3.endpoint;
      const region = settings?.region ?? s3.region;
      return [
        name,
        {
          type,
          bucket,
          prefix: settings?.prefix ?? '',
          ...(endpoint ? { endpoint } : { vendor: 'aws' }),
          ...(region ? { region } : {}),
        },
      ];
    }),
  );
}
