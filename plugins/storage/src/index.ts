/**
 * Browses the S3 and Cloud Storage buckets in the Backstage catalog.
 *
 * @packageDocumentation
 */

export { storagePlugin as default } from './plugin';
export { StorageClient, storageApiRef } from './api';
export type { BucketName, StorageApi } from './api';
