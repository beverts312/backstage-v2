import {
  MediaAssetSpec,
  MediaFile,
} from '@beverts312/backstage-plugin-media-common';

/** Whether a file is a version of the asset itself, for people to choose from. */
export function isVersion(
  { type }: Pick<MediaAssetSpec, 'type'>,
  { mimeType, role }: MediaFile,
): boolean {
  return role !== 'thumbnail' && mimeType.startsWith(`${type}/`);
}
