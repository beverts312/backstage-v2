import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  pages?: {
    /**
     * Group entity refs whose members may do anything with any page. The
     * pages backend also lets them attach pages to entities they do not own.
     * The frontend reads it too, to offer them that.
     * @visibility frontend
     */
    admins?: string[];
    /**
     * Protected labels. Only the owner of a protected label can add it to a
     * page or remove it. Any other label is standard: anyone who can edit a
     * page can set it. Labels are lowercase letters, digits and hyphens.
     */
    labels?: Array<{
      /** The label's name. */
      name: string;
      /**
       * The user or group that owns the label, as an entity ref. Members of
       * a group own what the group owns.
       */
      ownerRef: string;
      /** What the label is for, shown when picking labels. */
      description?: string;
    }>;
    /**
     * Files and images uploaded to pages.
     */
    assets?: {
      /**
       * The largest upload, in bytes. Defaults to 10485760 (10 MiB).
       */
      maxSize?: number;
      /**
       * The MIME types that may be uploaded, such as `image/png`; `image/*`
       * allows every image type. Defaults to common raster images, PDF,
       * plain text, CSV, Markdown, JSON, ZIP and Office documents. Only
       * PNG, JPEG, GIF, WebP and AVIF are served for display; everything
       * else is served as a download.
       */
      allowedTypes?: string[];
      /**
       * Where the bytes of uploads are kept. Defaults to the plugin's
       * database. Changing it does not move existing uploads.
       */
      storage?: {
        /**
         * `database` keeps uploads in the `page_assets` table. `gcs` keeps
         * them in a Google Cloud Storage bucket, reached with Application
         * Default Credentials.
         */
        type?: 'database' | 'gcs';
        /**
         * Settings for the `gcs` type.
         */
        gcs?: {
          /**
           * The bucket. It can stay private: uploads are only served through
           * the pages backend, which checks access to the page.
           */
          bucket?: string;
          /**
           * The start of each object's name, which ends with the asset's ID.
           * Defaults to `pages/assets/`; use `/` for the bucket root.
           */
          prefix?: string;
          /**
           * The Google Cloud project, if it cannot be found from the
           * environment.
           */
          projectId?: string;
        };
      };
    };
    /**
     * The copy of catalog entity owners kept for pages attached to entities.
     */
    entityOwners?: {
      /**
       * How often to refresh it from the catalog. Defaults to every 30
       * minutes, with a 10 minute timeout, starting a minute after the
       * backend.
       */
      schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
    };
  };
}
