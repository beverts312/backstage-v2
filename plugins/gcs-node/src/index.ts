/**
 * Node library for backend plugins that use Google Cloud Storage buckets.
 *
 * @packageDocumentation
 */
export { gcsServiceRef } from './serviceRef';
export {
  createGcsBucket,
  createGcsService,
  createInMemoryGcsService,
} from './createGcsService';
export { readGcsCredentials } from './credentials';
export type { GcsCredentials } from './credentials';
export { ObjectTooLargeError } from './errors';
export { GCS_OBJECTS_CHANGED_TOPIC } from './events';
export type { GcsObjectsChangedPayload } from './events';
export {
  readGcsConfig,
  isAllowedContentType,
  normalizeContentType,
} from './config';
export type { GcsBucketConfig, GcsConfig, GcsHttpAccess } from './config';
export type {
  GcsBucket,
  GcsDeleteOptions,
  GcsListOptions,
  GcsListResult,
  GcsObjectInfo,
  GcsPutOptions,
  GcsReadOptions,
  GcsService,
  GcsSignedReadUrlOptions,
} from './types';
