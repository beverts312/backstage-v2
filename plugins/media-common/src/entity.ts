import { DEFAULT_NAMESPACE, Entity } from '@backstage/catalog-model';
import { z } from 'zod';
import {
  MEDIA_ASSET_API_VERSION,
  MEDIA_ASSET_KIND,
  MEDIA_COLLECTION_KIND,
} from './constants';
import { createMediaAssetSchema, createMediaCollectionSchema } from './schemas';
import {
  MediaAssetEntity,
  MediaAssetSpec,
  MediaCollectionEntity,
  MediaCollectionSpec,
  MediaFile,
  MediaLocation,
} from './types';

/** Whether an entity is a `MediaAsset`. Its `spec` may be invalid. @public */
export function isMediaAsset(entity: Entity): entity is MediaAssetEntity {
  return (
    entity.apiVersion === MEDIA_ASSET_API_VERSION &&
    entity.kind === MEDIA_ASSET_KIND
  );
}

/** Whether an entity is a `MediaCollection`. Its `spec` may be invalid. @public */
export function isMediaCollection(
  entity: Entity,
): entity is MediaCollectionEntity {
  return (
    entity.apiVersion === MEDIA_ASSET_API_VERSION &&
    entity.kind === MEDIA_COLLECTION_KIND
  );
}

/**
 * The result of {@link getMediaAssetSpec}. Each error names the field it is
 * about.
 *
 * @public
 */
export type MediaAssetSpecResult =
  | { success: true; data: MediaAssetSpec }
  | { success: false; errors: string[] };

/**
 * The result of {@link getMediaCollectionSpec}. Each error names the field it is
 * about.
 *
 * @public
 */
export type MediaCollectionSpecResult =
  | { success: true; data: MediaCollectionSpec }
  | { success: false; errors: string[] };

const toResult = <T>(result: z.ZodSafeParseResult<T>) =>
  result.success
    ? { success: true as const, data: result.data }
    : {
        success: false as const,
        errors: result.error.issues.map(
          ({ path, message }) => `${['spec', ...path].join('.')}: ${message}`,
        ),
      };

/**
 * Validates and reads the `spec` of a media asset. Returns `undefined` if the
 * entity is not a `MediaAsset`.
 *
 * Entity refs become `kind:namespace/name` in lower case, with the entity's
 * own namespace if they have none.
 *
 * @public
 */
export function getMediaAssetSpec(
  entity: Entity,
): MediaAssetSpecResult | undefined {
  if (!isMediaAsset(entity)) {
    return undefined;
  }
  return toResult(
    createMediaAssetSchema(
      entity.metadata.namespace ?? DEFAULT_NAMESPACE,
    ).safeParse(entity.spec),
  );
}

/**
 * Validates and reads the `spec` of a media collection, as {@link getMediaAssetSpec}
 * does for an asset. Returns `undefined` if the entity is not a `MediaCollection`.
 *
 * @public
 */
export function getMediaCollectionSpec(
  entity: Entity,
): MediaCollectionSpecResult | undefined {
  if (!isMediaCollection(entity)) {
    return undefined;
  }
  return toResult(
    createMediaCollectionSchema(
      entity.metadata.namespace ?? DEFAULT_NAMESPACE,
    ).safeParse(entity.spec),
  );
}

/**
 * Whether only some people may view an asset or collection, which is so if it lists
 * readers.
 *
 * @public
 */
export function isRestricted(spec: Pick<MediaAssetSpec, 'access'>): boolean {
  return spec.access?.readers !== undefined;
}

/**
 * Where an asset was recorded: the location that someone set by hand, or else the one from
 * its file. Returns `undefined` if neither is known.
 *
 * @public
 */
export function getMediaAssetLocation(
  spec: Pick<MediaAssetSpec, 'location' | 'metadata'>,
): { location: MediaLocation; isSetByHand: boolean } | undefined {
  if (spec.location) {
    return { location: spec.location, isSetByHand: true };
  }
  const location = spec.metadata?.location;
  return location && { location, isSetByHand: false };
}

/** From the best to play to the last resort. */
const PLAYABLE_ROLES = ['proxy', 'mezzanine', 'original'] as const;

/**
 * The file to play or show for an asset: a proxy, else a mezzanine, else an
 * original. Of files with the same role, the first one listed goes first.
 * Returns `undefined` if there is none that `canPlay`.
 *
 * Only files of the asset's own type count, so a still image that is a proxy
 * of a video isn't picked.
 *
 * @param canPlay - Whether the browser can, such as from `canPlayType`.
 * @public
 */
export function pickPlayableFile(
  spec: Pick<MediaAssetSpec, 'type' | 'files'>,
  canPlay: (file: MediaFile) => boolean,
): MediaFile | undefined {
  return PLAYABLE_ROLES.flatMap(role =>
    spec.files.filter(file => file.role === role),
  ).find(file => file.mimeType.startsWith(`${spec.type}/`) && canPlay(file));
}
