/**
 * Node library that connects to the S3 and Cloud Storage buckets of any account.
 *
 * @packageDocumentation
 */
export { storageServiceRef } from './serviceRef';
export {
  createInMemoryStorageService,
  createStorageService,
} from './createStorageService';
export type {
  StorageBucket,
  StorageBucketTarget,
  StorageService,
} from './types';
