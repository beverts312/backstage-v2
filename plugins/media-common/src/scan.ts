import { MediaAssetType } from './types';

/** A search for media files that no asset has. @public */
export interface MediaScan {
  id: string;
  /** The entity ref of the bucket or file system. */
  bucket: string;
  /** The folder with all that is in it. Empty for all of the bucket, or else ends in `/`. */
  folder: string;
  /** Only `done` ones have looked at every file. */
  state: 'running' | 'done' | 'failed' | 'stopped';
  /** The entity ref of the user. */
  startedBy: string;
  /** An ISO time. */
  startedAt: string;
  finishedAt?: string;
  /** How many files it has looked at, of any type. */
  seen: number;
  /** How many media files without an asset it found, less those imported since. */
  found: number;
  /** Why it failed, for people. */
  reason?: string;
}

/** The latest first. @public */
export interface MediaScanList {
  scans: MediaScan[];
}

/** A media file that no asset has. @public */
export interface MediaScanFile {
  /** Where it is in the bucket. */
  path: string;
  type: MediaAssetType;
  /** In bytes. */
  size: number;
  /** When it was last written, as an ISO time. */
  updated: string;
}

/** A page of what a scan found, by path. @public */
export interface MediaScanFileList {
  files: MediaScanFile[];
  /** To get the next page with, if there is one. */
  nextAfter?: string;
}
