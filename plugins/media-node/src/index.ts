/**
 * Node library for backend plugins that use the stores with media files.
 *
 * @packageDocumentation
 */
export { mediaStoresServiceRef } from './serviceRef';
export { createMediaStoresService } from './createMediaStoresService';
export type {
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
