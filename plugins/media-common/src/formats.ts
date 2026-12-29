import { MEDIA_ASSET_TYPES } from './constants';
import { MediaAssetType } from './types';

/** The formats of media files, by their extension. */
const MIME_TYPES: Record<string, string> = {
  avi: 'video/x-msvideo',
  m2ts: 'video/mp2t',
  m4v: 'video/mp4',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
  mpeg: 'video/mpeg',
  mpg: 'video/mpeg',
  mts: 'video/mp2t',
  // Officially application/mxf, which doesn't say that it is a video.
  mxf: 'video/mxf',
  webm: 'video/webm',
  aac: 'audio/aac',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  oga: 'audio/ogg',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  avif: 'image/avif',
  bmp: 'image/bmp',
  dng: 'image/x-adobe-dng',
  gif: 'image/gif',
  heic: 'image/heic',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
};

/** What kind of media a file is. @public */
export interface MediaFormat {
  type: MediaAssetType;
  mimeType: string;
}

/**
 * Tells by the extension of a file what kind of media it is, or gives undefined if it
 * doesn't look like any.
 *
 * @public
 */
export function getMediaFormat(path: string): MediaFormat | undefined {
  const extension = /[^/]\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase() ?? '';
  const mimeType = Object.hasOwn(MIME_TYPES, extension)
    ? MIME_TYPES[extension]
    : undefined;
  const type = MEDIA_ASSET_TYPES.find(t => mimeType?.startsWith(`${t}/`));
  return type && { type, mimeType: mimeType! };
}
