/**
 * Node library that connects to the S3 and Cloud Storage buckets of any account, and to
 * file systems that are mounted to the backend.
 *
 * @packageDocumentation
 */
export { storageServiceRef } from './serviceRef';
export {
  createInMemoryStorageService,
  createStorageService,
} from './createStorageService';
export { createStorageCostEstimator } from './costs';
export type { StorageCostEstimator } from './costs';
export { Lock } from './Lock';
export { MountedFolder } from './MountedFolder';
export type { FolderFile, FolderList } from './MountedFolder';
export { checkPath } from './paths';
export type {
  StorageBucket,
  StorageBucketTarget,
  StorageService,
} from './types';
