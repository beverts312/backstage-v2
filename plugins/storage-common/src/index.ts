/**
 * What the frontend and backend of the storage plugin share.
 *
 * @packageDocumentation
 */

/** The ID of the storage plugin. @public */
export const STORAGE_PLUGIN_ID = 'storage';

export { getBucketLocation } from './location';
export type { BucketLocation, StorageVendor } from './location';
export { getFilesystemMounts, getFilesystemServer } from './filesystem';
export type { FilesystemMount } from './filesystem';
export { hasHiddenPart, isHidden } from './hidden';
export { isUsableFolder, isUsableKey } from './keys';
export {
  storageObjectDeletePermission,
  storageObjectReadPermission,
  storageObjectWritePermission,
  storagePermissions,
  storageUsageReadPermission,
} from './permissions';
export type { StorageObject, StorageObjectList } from './types';
export { estimateMonthlyCost, getListPrices } from './usage';
export type {
  BucketUsage,
  StorageClassUsage,
  StoragePrices,
  StoragePriceTier,
} from './usage';
