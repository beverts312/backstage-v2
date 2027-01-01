/**
 * Node library for backend plugins that use the stores with media files.
 *
 * @packageDocumentation
 */
export { mediaStoresServiceRef } from './serviceRef';
export { createMediaStoresService } from './createMediaStoresService';
export { readMediaStoreLocations } from './storeTargets';
export type { MediaStoreLocation } from './storeTargets';
export {
  createMediaCollectionLocation,
  createMediaEntityLocation,
  getMediaCollectionPath,
  getMediaEntityPath,
  MEDIA_COLLECTIONS_FOLDER,
  MEDIA_ENTITIES_CHANGED_TOPIC,
  MEDIA_ENTITIES_FOLDER,
  readMediaDefaults,
} from './defaults';
export type { MediaDefaults } from './defaults';
export type {
  MediaFileInfo,
  MediaListOptions,
  MediaListResult,
  MediaOutputPlace,
  MediaPutOptions,
  MediaReadOptions,
  MediaSignedReadUrlOptions,
  MediaStore,
  MediaStoreSettings,
  MediaStoresService,
  MediaStoreType,
} from './types';
