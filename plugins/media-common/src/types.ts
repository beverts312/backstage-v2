import { Entity } from '@backstage/catalog-model';
import {
  MEDIA_ACCESS_ROLES,
  MEDIA_ASSET_TYPES,
  MEDIA_FILE_ROLES,
  MEDIA_ORIENTATIONS,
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

/** Where something was recorded. @public */
export interface MediaLocation {
  /** In degrees, from -90 to 90. */
  latitude: number;
  /** In degrees, from -180 to 180. */
  longitude: number;
  /** In metres above sea level. */
  altitude?: number;
}

/**
 * What the original says about itself, besides what is in `duration`, `capturedAt` and its
 * entry in `files`. The workflow "Extract metadata" writes it.
 *
 * @public
 */
export interface MediaAssetMetadata {
  /** The make and model, such as `Google Pixel`. */
  camera?: string;
  lens?: string;
  /** In frames per second. */
  frameRate?: number;
  /** Of the whole file, in bits per second. */
  bitrate?: number;
  /** For video, as `codec` of the file is that of the picture. */
  audioCodec?: string;
  audioChannels?: number;
  /** Of the audio, in hertz. */
  sampleRate?: number;
  orientation?: (typeof MEDIA_ORIENTATIONS)[number];
  /** A name for the size, to filter by, such as `4k` or `12 MP`. */
  resolution?: string;
  location?: MediaLocation;
}

/** The parsed `spec` of a media asset. @public */
export interface MediaAssetSpec {
  type: MediaAssetType;
  /** Entity ref, as `kind:namespace/name`. */
  owner: string;
  /** Entity ref, as `kind:namespace/name`. */
  system?: string;
  /**
   * What it shows or is about, such as places and people. Entity refs of any kind, as
   * `kind:namespace/name`.
   */
  relatedTo?: string[];
  /** A date, or a date and time with an offset, in ISO 8601. */
  capturedAt?: string;
  /** In seconds. */
  duration?: number;
  /** At least one. */
  files: MediaFile[];
  metadata?: MediaAssetMetadata;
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
