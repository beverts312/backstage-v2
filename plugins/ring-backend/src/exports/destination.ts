import { FilesystemMount } from '@beverts312/backstage-plugin-storage-common';
import {
  StorageBucketTarget,
  StorageService,
} from '@beverts312/backstage-plugin-storage-node';
import { Readable } from 'node:stream';
import { ExportFailure } from './errors';

/** A bucket, or a file system by where it is mounted. */
export type ExportTarget =
  | StorageBucketTarget
  | { filesystem: FilesystemMount[] };

/** Where recordings go. Both kinds only show a file once all of it is there. */
export interface Destination {
  /** Whether files can say what they are. If not, they never have `metadata`. */
  hasMetadata: boolean;
  maxBytes: number;
  head(
    key: string,
  ): Promise<{ size: number; metadata?: Record<string, string> } | undefined>;
  /** Fails with a `ConflictError` if there is a file already. */
  add(
    key: string,
    body: Readable,
    metadata: Record<string, string>,
  ): Promise<{ size: number }>;
}

const contentType = 'video/mp4';

export async function openDestination(
  storage: StorageService,
  target: ExportTarget,
): Promise<Destination> {
  if ('filesystem' in target) {
    const folder = storage.openFilesystem(target.filesystem);
    if (!folder) {
      throw new ExportFailure('Backstage does not mount this file system');
    }
    return {
      hasMetadata: false,
      maxBytes: Infinity,
      head: key => folder.head(key),
      add: (key, body) => folder.put(key, body, { contentType, ifMatch: null }),
    };
  }
  const bucket = await storage.connect(target);
  return {
    hasMetadata: true,
    maxBytes: storage.maxUploadBytes,
    head: key => bucket.head(key),
    add: (key, body, metadata) =>
      bucket.put(key, body, { contentType, metadata, ifMatch: null }),
  };
}
