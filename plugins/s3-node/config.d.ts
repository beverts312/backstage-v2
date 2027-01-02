export interface Config {
  /**
   * Amazon S3 buckets that backend plugins may use.
   */
  s3?: {
    /**
     * The default region, if it cannot be found from the environment.
     * Credentials come from the AWS SDK's default chain, such as IAM roles
     * for service accounts on EKS or `AWS_PROFILE`, unless a bucket has its
     * own.
     * @visibility backend
     */
    region?: string;

    /**
     * A custom endpoint, for S3-compatible stores such as MinIO or
     * Cloudflare R2. It applies to every bucket without its own.
     * @visibility backend
     */
    endpoint?: string;

    /**
     * Address buckets in the path (`<endpoint>/<bucket>`) instead of the
     * host name. Many S3-compatible stores need this. Defaults to false.
     * @visibility backend
     */
    forcePathStyle?: boolean;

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
       * The bucket's region, if it differs from `s3.region`.
       * @visibility backend
       */
      region?: string;

      /**
       * The bucket's endpoint, if it differs from `s3.endpoint`, for buckets
       * in different stores.
       * @visibility backend
       */
      endpoint?: string;

      /**
       * If it differs from `s3.forcePathStyle`.
       * @visibility backend
       */
      forcePathStyle?: boolean;

      /**
       * An access key for this bucket, instead of the default credentials.
       */
      credentials?: {
        /**
         * @visibility secret
         */
        accessKeyId: string;
        /**
         * @visibility secret
         */
        secretAccessKey: string;
      };

      /**
       * Confines every object to this folder of the bucket.
       * @visibility backend
       */
      prefix?: string;

      /**
       * Who may read the bucket's objects over HTTP, at
       * `/api/s3/buckets/<name>/objects/<key>`. `none` (the default) keeps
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
