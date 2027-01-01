export interface Config {
  media?: {
    /**
     * Where Backstage puts what it makes, as entity refs of buckets in the catalog, such
     * as `acme-media` or `resource:default/acme-media`. They have to be from
     * `media.buckets.locations`.
     */
    defaults?: {
      /**
       * Where the YAML of imported assets goes, in `assets/<name>/asset.yaml`, and that of
       * new collections, in `collections/<name>/collection.yaml`. The catalog reads it from
       * there, so whoever can write to this bucket can add assets with any file in a store.
       * It can't be public.
       * @visibility backend
       */
      entityBucket?: string;
      /**
       * Where thumbnails that workflows make go. Defaults to `entityBucket`.
       * @visibility backend
       */
      thumbnailBucket?: string;
      /**
       * Where other files that workflows make go, such as proxies. Defaults to `entityBucket`.
       * @visibility backend
       */
      proxyBucket?: string;
    };

    /**
     * Which buckets in the catalog can be stores.
     */
    buckets?: {
      /**
       * A bucket can be used, and is a store with `spec.media`, if its entity comes from one of these:
       * a URL with a branch, or a path for `file` locations. One that ends in a slash is
       * a folder. Whoever can change files there decides which buckets Backstage opens.
       * @visibility backend
       */
      locations?: string[];
    };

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

      /**
       * Where thumbnails of its files go. Defaults to `media.defaults.thumbnailBucket`.
       */
      thumbnails?: {
        /**
         * The entity ref of a bucket from `media.buckets.locations`.
         * @visibility backend
         */
        bucket: string;
        /**
         * A folder in it. They go to `assets/<name>/` there.
         * @visibility backend
         */
        path?: string;
      };

      /**
       * Where all else goes that workflows make of its files. Defaults to
       * `media.defaults.proxyBucket`.
       */
      proxies?: {
        /**
         * The entity ref of a bucket from `media.buckets.locations`.
         * @visibility backend
         */
        bucket: string;
        /**
         * A folder in it. They go to `assets/<name>/` there.
         * @visibility backend
         */
        path?: string;
      };
    }>;
  };
}
