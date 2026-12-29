/** An object in a bucket. @public */
export interface StorageObject {
  /** Its full name, with the folders it is in. */
  key: string;
  /** In bytes. */
  size: number;
  /** When it was last written, as an ISO time. */
  updated: string;
}

/** A page of what is directly in a folder of a bucket. @public */
export interface StorageObjectList {
  /** The folders in it. Full names, each ending in `/`. */
  folders: string[];
  objects: StorageObject[];
  /** For the next page, if there may be more. */
  nextPageToken?: string;
  /** The largest file that can be uploaded, in bytes. */
  maxUploadBytes: number;
}
