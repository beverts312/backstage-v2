import {
  KubernetesValidatorFunctions,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/**
 * Where Backstage puts what it makes, as full entity refs of buckets in the catalog. Each
 * is also the name of a store. Nothing makes thumbnails or proxies yet.
 *
 * @public
 */
export interface MediaDefaults {
  entityBucket?: string;
  /** The `entityBucket`, unless there is another one. */
  thumbnailBucket?: string;
  /** The `entityBucket`, unless there is another one. */
  proxyBucket?: string;
}

/**
 * Reads `media.defaults`. Throws if one of them can't be a bucket in the catalog, but
 * doesn't look whether it is there.
 *
 * @public
 */
export function readMediaDefaults(config: Config): MediaDefaults {
  const read = (key: keyof MediaDefaults): string | undefined => {
    const path = `media.defaults.${key}`;
    const value = config.getOptionalString(path);
    if (value === undefined) {
      return undefined;
    }
    const invalid = (problem: string) =>
      new InputError(`Invalid config at ${path}: ${problem}`);
    let ref;
    try {
      ref = parseEntityRef(value, {
        defaultKind: 'resource',
        defaultNamespace: 'default',
      });
    } catch (error) {
      throw invalid((error as Error).message);
    }
    if (
      ref.kind.toLowerCase() !== 'resource' ||
      !KubernetesValidatorFunctions.isValidObjectName(ref.name) ||
      !KubernetesValidatorFunctions.isValidNamespace(
        ref.namespace.toLowerCase(),
      )
    ) {
      throw invalid(
        `'${value}' is not the entity ref of a bucket, such as resource:default/acme-media`,
      );
    }
    if (!config.getOptionalStringArray('media.buckets.locations')?.length) {
      throw invalid(
        'media.buckets.locations has to say where the entity of the bucket comes from',
      );
    }
    return stringifyEntityRef(ref);
  };
  const entityBucket = read('entityBucket');
  return {
    entityBucket,
    thumbnailBucket: read('thumbnailBucket') ?? entityBucket,
    proxyBucket: read('proxyBucket') ?? entityBucket,
  };
}

/** The folder in the default entity bucket with a folder for each asset. @public */
export const MEDIA_ENTITIES_FOLDER = 'assets';

/** Where the YAML of an asset is in the default entity bucket. @public */
export const getMediaEntityPath = (name: string) =>
  `${MEDIA_ENTITIES_FOLDER}/${name}/asset.yaml`;

/** Says that YAML in the default entity bucket is different. It has no payload. @public */
export const MEDIA_ENTITIES_CHANGED_TOPIC = 'media.entities.changed';

/** What the catalog has as the location of an asset in the default entity bucket. @public */
export const createMediaEntityLocation = (bucketRef: string, name: string) =>
  `media-bucket:${bucketRef}/${getMediaEntityPath(name)}`;
