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
