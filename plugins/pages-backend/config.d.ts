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
