import {
  MediaAssetSpec,
  MediaFile,
} from '@beverts312/backstage-plugin-media-common';

/** The images that every browser shows. */
const IMAGES = [
  'apng',
  'avif',
  'bmp',
  'gif',
  'jpeg',
  'png',
  'svg+xml',
  'webp',
].map(type => `image/${type}`);

/** Whether this browser says that it can play or show a file. */
export function canPlay({ mimeType }: MediaFile): boolean {
  if (mimeType.startsWith('image/')) {
    return IMAGES.includes(mimeType);
  }
  // This element answers for audio too.
  return document.createElement('video').canPlayType(mimeType) !== '';
}

/** Whether a file is a version of the asset itself, for people to choose from. */
export function isVersion(
  { type }: Pick<MediaAssetSpec, 'type'>,
  { mimeType, role }: MediaFile,
): boolean {
  return role !== 'thumbnail' && mimeType.startsWith(`${type}/`);
}

/** The place in `spec.files` of the picture for cards, if there is one. */
export function findThumbnail({ files }: MediaAssetSpec): number | undefined {
  const index = files.findIndex(
    file => file.role === 'thumbnail' && canPlay(file),
  );
  return index === -1 ? undefined : index;
}
