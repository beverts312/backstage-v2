export interface Config {
  /**
   * How the backend gets into the buckets of the catalog. Who may use them is in
   * `global.storage.admin`.
   */
  storage?: {
    /**
     * The largest file that can be uploaded, in bytes. Defaults to 100 MiB.
     * @visibility backend
     */
    maxUploadBytes?: number;

    aws?: {
      /**
       * The region for buckets whose entity has none. Defaults to `us-east-1`.
       * @visibility backend
       */
      region?: string;

      /**
       * An access key. Defaults to the AWS SDK's own chain, such as
       * `AWS_ACCESS_KEY_ID`, `AWS_PROFILE` or the role of the host.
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
       * The name of the role to assume for buckets in another account than that of the
       * credentials. Defaults to `OrganizationAccountAccessRole`. Its sessions are
       * limited to the objects of one bucket, or to reading metrics.
       * @visibility backend
       */
      role?: string;
    };

    google?: {
      /**
       * The Google Cloud project, if it cannot be found from the credentials or the
       * environment.
       * @visibility backend
       */
      projectId?: string;

      /**
       * The key of a service account, as an object or as JSON text, such as from
       * `$file`. Defaults to Application Default Credentials.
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
    };

    /**
     * The file systems that are mounted to the backend, such as shares of a NAS. One in
     * the catalog can be browsed if its `spec.mounts` has this `entity` and one of these
     * `paths`. No other folder is ever opened, whatever the catalog says.
     */
    mounts?: {
      /**
       * What this Backstage is in the catalog, such as `component:default/backstage`.
       * @visibility backend
       */
      entity: string;
      paths: Array<{
        /**
         * The same as in the catalog, as an absolute path.
         * @visibility backend
         */
        path: string;
        /**
         * Where it really is, if that isn't `path`, such as for development.
         * @visibility backend
         */
        folder?: string;
      }>;
    };

    /**
     * Prices for the estimated cost of buckets. They go before the built-in list
     * prices, which are only for some regions in the US.
     */
    prices?: Array<{
      /**
       * @visibility backend
       */
      vendor: 'aws' | 'google';
      /**
       * The region, or the location of a bucket on Google Cloud, such as `eu`.
       * @visibility backend
       */
      region: string;
      /**
       * USD per GiB and month by storage class, such as `STANDARD: 0.023`.
       * @visibility backend
       */
      usdPerGiBMonth: { [storageClass: string]: number };
    }>;
  };
}
