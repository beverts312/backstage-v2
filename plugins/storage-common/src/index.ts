/**
 * What the frontend and backend of the storage plugin share.
 *
 * @packageDocumentation
 */

/** The ID of the storage plugin. @public */
export const STORAGE_PLUGIN_ID = 'storage';

export { getBucketLocation } from './location';
export type { BucketLocation, StorageVendor } from './location';
export { isUsableFolder, isUsableKey } from './keys';
export {
  storageObjectDeletePermission,
  storageObjectReadPermission,
  storageObjectWritePermission,
  storagePermissions,
} from './permissions';
export type { StorageObject, StorageObjectList } from './types';
