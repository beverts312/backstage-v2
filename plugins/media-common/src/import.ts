import { MediaAssetDetails, MediaAssetSharing } from './edit';
import { MediaAssetType } from './types';

/** A workflow that can be run on an asset right after its import. @public */
export interface MediaImportWorkflow {
  id: string;
  title: string;
  description?: string;
  /** The types of assets that it can work with. */
  types: MediaAssetType[];
  /** Whether the backend runs it after an import by itself, so nobody has to start it. */
  isAutomatic?: boolean;
}

/** What to know before a file of a bucket is imported. @public */
export interface MediaImportInfo {
  /**
   * Whether people can read the files of the bucket without Backstage. Then the asset
   * can't be only for some.
   */
  isPublic: boolean;
  /** Where the YAML of the asset goes, for people. */
  target: string;
  /**
   * What the user can run on new assets, and what runs on them by itself. Undefined if there
   * is nothing.
   */
  workflows?: MediaImportWorkflow[];
}

/** Makes an asset of a file in a bucket. The file stays where it is. @public */
export interface MediaImportRequest {
  /** The entity ref of the bucket, or of a file system that Backstage mounts. */
  bucket: string;
  /** The file in the bucket. */
  path: string;
  details: MediaAssetDetails;
  /** Entity refs of what it shows or is about. */
  relatedTo?: string[];
  /** When it was made: a date, or a date and time with an offset. */
  capturedAt?: string;
  sharing: MediaAssetSharing;
}

/** @public */
export interface MediaImportResult {
  /** The entity ref of the new asset. The catalog may take some seconds to have it. */
  entityRef: string;
  /** Where its YAML is, for people. */
  source: string;
}

/** One of many files to import. @public */
export interface MediaImportJobRequestFile {
  /** The file in the bucket. */
  path: string;
  title?: string;
  /** When it was made: a date, or a date and time with an offset. */
  capturedAt?: string;
  /** Entity refs of what it shows, besides those for all files. */
  relatedTo?: string[];
}

/** Makes assets of many files in a bucket, in the background. @public */
export interface MediaImportJobRequest {
  /** The entity ref of the bucket, or of a file system that Backstage mounts. */
  bucket: string;
  /** From 1 to 5000. */
  files: MediaImportJobRequestFile[];
  /** For all files. Each has its own title. */
  details: Omit<MediaAssetDetails, 'title'>;
  /** Entity refs of what all of them show or are about. */
  relatedTo?: string[];
  sharing: MediaAssetSharing;
  /** The IDs of workflows to run on the new assets, besides those that are automatic. */
  workflows?: string[];
}

/** An import of many files. @public */
export interface MediaImportJob {
  id: string;
  /** The entity ref of the bucket or file system. */
  bucket: string;
  /** Only `done` ones have tried every file. */
  state: 'running' | 'done' | 'stopped';
  /** Whether it stops after the file that it is at. */
  isStopping?: boolean;
  /** The entity ref of the user. */
  startedBy: string;
  /** An ISO time. */
  startedAt: string;
  finishedAt?: string;
  /** How many files it has, without those that another import had already. */
  total: number;
  imported: number;
  /** How many files could not be imported. */
  failed: number;
}

/** The latest first. @public */
export interface MediaImportJobList {
  jobs: MediaImportJob[];
}

/** What became of a file. @public */
export interface MediaImportJobFile {
  path: string;
  /** Those that are `skipped` weren't tried, as the import ended before. */
  state: 'pending' | 'imported' | 'failed' | 'skipped';
  /** The entity ref of the new asset, if it is known. */
  entityRef?: string;
  /** Why it failed, for people. */
  message?: string;
}

/** A page of the files of an import, in their order. @public */
export interface MediaImportJobFileList {
  files: MediaImportJobFile[];
  /** To get the next page with, if there is one. */
  nextAfter?: number;
}
