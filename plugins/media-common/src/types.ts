import { Entity } from '@backstage/catalog-model';
import {
  MEDIA_ACCESS_ROLES,
  MEDIA_ASSET_TYPES,
  MEDIA_FILE_ROLES,
} from './constants';

/** @public */
export type MediaAssetType = (typeof MEDIA_ASSET_TYPES)[number];

/** @public */
export type MediaFileRole = (typeof MEDIA_FILE_ROLES)[number];

/** @public */
export type MediaAccessRole = (typeof MEDIA_ACCESS_ROLES)[number];

/** One of the files of an asset. @public */
export interface MediaFile {
  role: MediaFileRole;
  /** Tells files with the same role apart. Always set for `other`. */
  label?: string;
  /**
   * The name of a store, or the entity ref of a bucket in the catalog, such as
   * `resource:default/raw-footage`.
   */
  store: string;
  /** Where the file is in the store, without a leading slash. */
  path: string;
  /** In lower case and without parameters, such as `video/mp4`. */
  mimeType: string;
  /** In bytes. */
  size?: number;
  /** In pixels. */
  width?: number;
  /** In pixels. */
  height?: number;
  /** Free text, such as `h264`. */
  codec?: string;
}

/**
 * Who may do what with an asset, besides its owner. Each list has entity refs
 * of users and groups, as `kind:namespace/name`, and is never empty.
 *
 * @public
 */
export interface MediaAccess {
  /** Who may view it. Without this list, everyone who is signed in may. */
  readers?: string[];
  /** Who may also edit its details. */
  editors?: string[];
  /** Who may also change its access. */
  admins?: string[];
}

/** The parsed `spec` of a media asset. @public */
export interface MediaAssetSpec {
  type: MediaAssetType;
  /** Entity ref, as `kind:namespace/name`. */
  owner: string;
  /** Entity ref, as `kind:namespace/name`. */
  system?: string;
  /** A date, or a date and time with an offset, in ISO 8601. */
  capturedAt?: string;
  /** In seconds. */
  duration?: number;
  /** At least one. */
  files: MediaFile[];
  access?: MediaAccess;
}

/**
 * An entity of kind `MediaAsset`. Its `spec` is as written, so use
 * `getMediaAssetSpec` to validate and read it.
 *
 * @public
 */
export interface MediaAssetEntity extends Entity {
  kind: 'MediaAsset';
  spec: NonNullable<Entity['spec']>;
}
