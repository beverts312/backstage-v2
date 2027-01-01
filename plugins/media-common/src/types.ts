import { Entity } from '@backstage/catalog-model';
import {
  MEDIA_ACCESS_ROLES,
  MEDIA_ASSET_TYPES,
  MEDIA_FILE_ROLES,
  MEDIA_HDR_FORMATS,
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
  /** The SHA-256 of all of it, as 64 hexadecimal digits in lower case. */
  sha256?: string;
}

/**
 * Who may do what with an asset or collection, besides its owner. Each list has entity refs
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

/** How a photo was taken. @public */
export interface MediaExposure {
  /** In seconds, such as `0.004`. */
  shutterSpeed?: number;
  /** The f-number, such as `1.8`. */
  aperture?: number;
  iso?: number;
  /** In millimetres. */
  focalLength?: number;
  /** What it would be on a 35 mm camera, in millimetres. */
  focalLength35mm?: number;
  /** Whether the flash fired. */
  flash?: boolean;
}

/** How the picture of a video is stored. @public */
export interface MediaColor {
  /** Of the codec, such as `Main 10`. */
  profile?: string;
  /** Such as `yuv420p10le`. */
  pixelFormat?: string;
  /** Per channel. */
  bitDepth?: number;
  /** Such as `bt709`. */
  space?: string;
  /** Only for a high dynamic range. */
  hdr?: (typeof MEDIA_HDR_FORMATS)[number];
}

/** What a recording is, mostly for music. @public */
export interface MediaTags {
  title?: string;
  artist?: string;
  album?: string;
  /** Its number on the album. */
  track?: number;
  genre?: string;
  year?: number;
}

/** Who made something, and with what. @public */
export interface MediaCredits {
  creator?: string;
  copyright?: string;
  description?: string;
  keywords?: string[];
  /** What wrote the file. */
  software?: string;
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
  /** Of the first frame of a video, such as `01:00:00:00`. */
  timecode?: string;
  /** Of an image. */
  exposure?: MediaExposure;
  /** Of a video. */
  color?: MediaColor;
  /** Of audio. */
  tags?: MediaTags;
  credits?: MediaCredits;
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
  /**
   * Where it was recorded, if someone set that by hand. It goes before the one in
   * `metadata`, so use `getMediaAssetLocation` to read it.
   */
  location?: Pick<MediaLocation, 'latitude' | 'longitude'>;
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

/** The parsed `spec` of a media collection. @public */
export interface MediaCollectionSpec {
  /** Entity ref, as `kind:namespace/name`. */
  owner: string;
  /** Who may do what with the collection. It gives no access to its assets. */
  access?: MediaAccess;
}

/**
 * An entity of kind `MediaCollection`. Its `spec` is as written, so use
 * `getMediaCollectionSpec` to validate and read it.
 *
 * @public
 */
export interface MediaCollectionEntity extends Entity {
  kind: 'MediaCollection';
  spec: NonNullable<Entity['spec']>;
}
