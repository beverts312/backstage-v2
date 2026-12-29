import { MediaAssetDetails, MediaAssetSharing } from './edit';

/** What to know before a file of a bucket is imported. @public */
export interface MediaImportInfo {
  /**
   * Whether people can read the files of the bucket without Backstage. Then the asset
   * can't be only for some.
   */
  isPublic: boolean;
  /** Where the YAML of the asset goes, for people. */
  target: string;
}

/** Makes an asset of a file in a bucket. The file stays where it is. @public */
export interface MediaImportRequest {
  /** The entity ref of the bucket. */
  bucket: string;
  /** The file in the bucket. */
  path: string;
  details: MediaAssetDetails;
  sharing: MediaAssetSharing;
}

/** @public */
export interface MediaImportResult {
  /** The entity ref of the new asset. The catalog may take some seconds to have it. */
  entityRef: string;
  /** Where its YAML is, for people. */
  source: string;
}
