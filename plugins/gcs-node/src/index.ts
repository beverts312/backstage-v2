/**
 * Node library for backend plugins that use Google Cloud Storage buckets.
 *
 * @packageDocumentation
 */
export { gcsServiceRef } from './serviceRef';
export { createGcsService, createInMemoryGcsService } from './createGcsService';
export { ObjectTooLargeError } from './errors';
export {
  readGcsConfig,
  isAllowedContentType,
  normalizeContentType,
} from './config';
export type { GcsBucketConfig, GcsConfig, GcsHttpAccess } from './config';
export type {
  GcsBucket,
  GcsListOptions,
  GcsListResult,
  GcsObjectInfo,
  GcsPutOptions,
  GcsReadOptions,
  GcsService,
  GcsSignedReadUrlOptions,
} from './types';
