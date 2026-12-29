import { DEFAULT_NAMESPACE, Entity } from '@backstage/catalog-model';
import { MEDIA_ASSET_API_VERSION, MEDIA_ASSET_KIND } from './constants';
import { createMediaAssetSchema } from './schemas';
import { MediaAssetEntity, MediaAssetSpec, MediaFile } from './types';

/** Whether an entity is a `MediaAsset`. Its `spec` may be invalid. @public */
export function isMediaAsset(entity: Entity): entity is MediaAssetEntity {
  return (
    entity.apiVersion === MEDIA_ASSET_API_VERSION &&
    entity.kind === MEDIA_ASSET_KIND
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
  const result = createMediaAssetSchema(
    entity.metadata.namespace ?? DEFAULT_NAMESPACE,
  ).safeParse(entity.spec);
  return result.success
    ? { success: true, data: result.data }
    : {
        success: false,
        errors: result.error.issues.map(
          ({ path, message }) => `${['spec', ...path].join('.')}: ${message}`,
        ),
      };
}

/**
 * Whether only some people may view an asset, which is so if it lists readers.
 *
 * @public
 */
export function isRestricted(spec: Pick<MediaAssetSpec, 'access'>): boolean {
  return spec.access?.readers !== undefined;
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
