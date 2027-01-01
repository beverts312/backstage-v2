import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { readGcsConfig } from '@beverts312/backstage-plugin-gcs-node';
import { readS3Config } from '@beverts312/backstage-plugin-s3-node';
import { isAbsolute, resolve } from 'path';
import { OUTPUTS, readOutputPlace } from './storeSettings';
import { MediaStoreSettings } from './types';

/** One entry of `media.stores`. */
export type MediaStoreConfig = (
  | { name: string; type: 's3' | 'gcs'; bucket: string }
  | { name: string; type: 'file'; root: string }
) &
  Pick<MediaStoreSettings, 'thumbnails' | 'proxies'>;

// As in the schema of MediaAsset, in media-common.
export const STORE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Reads and checks `media.stores`; a bad config stops the backend. */
export function readMediaStoresConfig(config: Config): MediaStoreConfig[] {
  const seen = new Set<string>();
  return (config.getOptionalConfigArray('media.stores') ?? []).map(
    (store, index) => {
      const invalid = (key: string, problem: string) =>
        new InputError(
          `Invalid config at media.stores[${index}].${key}: ${problem}`,
        );

      const name = store.getString('name');
      if (!STORE_NAME.test(name)) {
        throw invalid('name', `'${name}' must have only a-z, 0-9 and -`);
      }
      if (seen.has(name)) {
        throw invalid('name', `'${name}' is there twice`);
      }
      seen.add(name);

      const places: Pick<MediaStoreSettings, 'thumbnails' | 'proxies'> = {};
      for (const key of OUTPUTS.filter(one => store.has(one))) {
        const place = readOutputPlace(store.getOptional(key), key);
        if ('problem' in place) {
          throw new InputError(
            `Invalid config at media.stores[${index}].${place.problem}`,
          );
        }
        if (!config.getOptionalStringArray('media.buckets.locations')?.length) {
          throw invalid(
            key,
            'media.buckets.locations has to say where the entity of the bucket comes from',
          );
        }
        places[key] = place;
      }

      const type = store.getString('type');
      if (type === 'file') {
        if (store.has('bucket')) {
          throw invalid('bucket', 'a file store has a root instead');
        }
        const root = resolve('/', store.getString('root'));
        if (!isAbsolute(store.getString('root')) || root === resolve('/')) {
          throw invalid(
            'root',
            'it must be the absolute path of a folder, other than /',
          );
        }
        return { name, type, root, ...places };
      }
      if (type !== 's3' && type !== 'gcs') {
        throw invalid('type', `'${type}' is not one of s3, gcs, file`);
      }
      if (store.has('root')) {
        throw invalid('root', `an ${type} store has a bucket instead`);
      }
      const bucket = store.getString('bucket');
      const settings = (
        type === 's3' ? readS3Config(config) : readGcsConfig(config)
      ).buckets.find(b => b.name === bucket);
      if (!settings) {
        throw invalid('bucket', `'${bucket}' is not in ${type}.buckets`);
      }
      if (settings.http !== 'none') {
        throw invalid(
          'bucket',
          `'${bucket}' has http: ${settings.http} in ${type}.buckets, which lets people read its files without access to the asset. Set it to none`,
        );
      }
      return { name, type, bucket, ...places };
    },
  );
}
