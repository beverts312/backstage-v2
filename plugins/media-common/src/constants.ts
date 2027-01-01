/** @public */
export const MEDIA_PLUGIN_ID = 'media';

/** The `apiVersion` of `MediaAsset` and `MediaCollection` entities. @public */
export const MEDIA_ASSET_API_VERSION = 'media.beverts312.io/v1alpha1';

/** The `kind` of `MediaAsset` entities. @public */
export const MEDIA_ASSET_KIND = 'MediaAsset';

/**
 * The `kind` of `MediaCollection` entities. An asset is in a collection if its
 * `spec.relatedTo` names it.
 *
 * @public
 */
export const MEDIA_COLLECTION_KIND = 'MediaCollection';

/** Each `spec.type` of a `MediaAsset`. @public */
export const MEDIA_ASSET_TYPES = ['audio', 'video', 'image'] as const;

/** What a file of an asset can be for. @public */
export const MEDIA_FILE_ROLES = [
  'original',
  'mezzanine',
  'proxy',
  'thumbnail',
  'captions',
  'other',
] as const;

/**
 * The roles that someone can have for an asset. Each may do everything that
 * the ones before it may.
 *
 * @public
 */
export const MEDIA_ACCESS_ROLES = ['reader', 'editor', 'admin'] as const;

/**
 * The relation from an asset to each entity in its `spec.relatedTo`.
 *
 * @public
 */
export const RELATION_RELATED_TO = 'relatedTo';

/**
 * The other end of {@link RELATION_RELATED_TO}. Entities don't have it for assets that only
 * some people may view, so to find all of them, look for `spec.relatedTo` in the catalog.
 *
 * @public
 */
export const RELATION_HAS_MEDIA = 'hasMedia';

/** How a picture is held, as it is shown. @public */
export const MEDIA_ORIENTATIONS = ['landscape', 'portrait', 'square'] as const;

/** The kinds of video with a high dynamic range. @public */
export const MEDIA_HDR_FORMATS = ['HDR10', 'HLG', 'Dolby Vision'] as const;

/**
 * Set to `true` on the entity of a bucket, it lists the bucket with those that are for
 * media. It gives nobody access, and doesn't make the bucket a media store.
 *
 * @public
 */
export const MEDIA_RELATED_ANNOTATION = 'media.beverts312.io/related';
