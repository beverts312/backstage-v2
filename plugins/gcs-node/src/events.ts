/**
 * The topic of the event to publish after a plugin changed objects that others may have
 * read, such as files with entities. Its payload is a `GcsObjectsChangedPayload`.
 *
 * @public
 */
export const GCS_OBJECTS_CHANGED_TOPIC = 'gcs.objects.changed';

/** @public */
export interface GcsObjectsChangedPayload {
  bucket: string;
  /** The full names of those that were written or deleted, with any prefix. */
  objects: string[];
}
