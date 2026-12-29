export interface Config {
  media?: {
    /**
     * Where the files of media assets are. An asset names a store, and never a
     * bucket or folder.
     */
    stores?: Array<{
      /**
       * The name for assets to use, with only a-z, 0-9 and -.
       * @visibility backend
       */
      name: string;

      /**
       * `s3` is for Amazon S3 and compatible stores such as Wasabi, `gcs` for
       * Google Cloud Storage, and `file` for a folder that is mounted to the
       * backend.
       * @visibility backend
       */
      type: 's3' | 'gcs' | 'file';

      /**
       * For `s3` and `gcs`: a bucket in `s3.buckets` or `gcs.buckets`. Its
       * `http` has to be `none`.
       * @visibility backend
       */
      bucket?: string;

      /**
       * For `file`: the folder, as an absolute path.
       * @visibility backend
       */
      root?: string;
    }>;
  };
}
