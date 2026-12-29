/**
 * Node library for backend plugins that use the stores with media files.
 *
 * @packageDocumentation
 */
export { mediaStoresServiceRef } from './serviceRef';
export { createMediaStoresService } from './createMediaStoresService';
export { openMediaBucket } from './openMediaBucket';
export {
  canHaveMediaRole,
  getMediaFolderRole,
  readMediaFileName,
} from './fileNames';
export {
  ANNOTATION_MEDIA_SCAN,
  DERIVE_MEDIA_WORKFLOW,
  MediaDeriver,
  getMediaScanId,
} from './MediaDeriver';
export type {
  DeriveMediaInput,
  DeriveMediaResult,
  MediaDerivePlan,
  MediaDeriveStatus,
} from './MediaDeriver';
export type {
  MediaBucketScan,
  MediaBucketScans,
  MediaBucketTarget,
  MediaFileInfo,
  MediaListOptions,
  MediaListResult,
  MediaPutOptions,
  MediaReadOptions,
  MediaSignedReadUrlOptions,
  MediaStore,
  MediaStoresService,
  MediaStoreType,
} from './types';
export { MEDIA_YAML_CHANGED_TOPIC } from './events';
export type { MediaYamlChangedEvent } from './events';
