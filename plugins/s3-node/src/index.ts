/**
 * Node library for backend plugins that use Amazon S3 buckets.
 *
 * @packageDocumentation
 */
export { s3ServiceRef } from './serviceRef';
export {
  createS3Bucket,
  createS3Service,
  createInMemoryS3Service,
} from './createS3Service';
export { ObjectTooLargeError } from './errors';
export {
  readS3Config,
  isAllowedContentType,
  normalizeContentType,
} from './config';
export type { S3BucketConfig, S3Config, S3HttpAccess } from './config';
export type {
  S3Bucket,
  S3ListOptions,
  S3ListResult,
  S3ObjectInfo,
  S3ObjectSummary,
  S3PutOptions,
  S3ReadOptions,
  S3Service,
  S3SignedReadUrlOptions,
} from './types';
