export interface Config {
  /**
   * Google Cloud Storage buckets that backend plugins may use.
   */
  gcs?: {
    /**
     * The Google Cloud project, if it cannot be found from the credentials or
     * the environment.
     * @visibility backend
     */
    projectId?: string;

    /**
     * The key of a service account, as an object or as JSON text, such as from
     * `$file`. Only used for the buckets below. Defaults to Application Default
     * Credentials, such as Workload Identity on GKE.
     * @visibility secret
     * @deepVisibility secret
     */
    credentials?:
      | string
      | {
          client_email: string;
          private_key: string;
          project_id?: string;
          [key: string]: unknown;
        };

    /**
     * The origins that may embed served objects in a frame, as CSP
     * `frame-ancestors` sources. Defaults to `'self'`.
     * @visibility backend
     */
    frameAncestors?: string[];

    /**
     * Serve HTML, SVG and other XML objects over HTTP in a CSP sandbox, so they cannot
     * use the Backstage user's cookie or tokens. Defaults to true.
     * @visibility backend
     */
    sandboxActiveContent?: boolean;

    /**
     * The buckets plugins may use. A bucket that is not listed here is
     * refused, whatever the caller asks for.
     * @visibility backend
     */
    buckets?: Array<{
      /**
       * The bucket name.
       * @visibility backend
       */
      name: string;

      /**
       * Confines every object to this folder of the bucket.
       * @visibility backend
       */
      prefix?: string;

      /**
       * Who may read the bucket's objects over HTTP, at
       * `/api/gcs/buckets/<name>/objects/<key>`. `none` (the default) keeps
       * the bucket reachable from backend plugins only. `authenticated`
       * needs a signed-in Backstage user or a service. `public` needs
       * nothing, so only use it for content that anyone may read.
       * @visibility backend
       */
      http?: 'none' | 'authenticated' | 'public';

      /**
       * The largest object a write may create, in bytes.
       * @visibility backend
       */
      maxBytes?: number;

      /**
       * The content types a write may create, such as `image/png`;
       * `image/*` allows every image type. Defaults to any.
       * @visibility backend
       */
      allowedContentTypes?: string[];

      /**
       * The Cache-Control header for HTTP reads. Defaults to the object's
       * own setting, then to `private, no-cache` (`public, max-age=300` for
       * a public bucket).
       * @visibility backend
       */
      cacheControl?: string;

      /**
       * The object served for a folder URL, such as `index.html`.
       * @visibility backend
       */
      indexDocument?: string;
    }>;
  };
}
