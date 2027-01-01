export interface Config {
  /**
   * People in the catalog who can't sign in.
   */
  people?: {
    /**
     * The GitHub repo that people are in. It is read and changed with the
     * credentials in `integrations.github`. Without it or `catalogBucket`, people
     * can't be changed in Backstage.
     */
    catalogRepo?: {
      /**
       * The repo's URL, such as `https://github.com/me/catalog`.
       * @visibility backend
       */
      url: string;

      /**
       * The default is `main`. People are committed to it, without a pull
       * request.
       * @visibility backend
       */
      branch?: string;

      /**
       * The folder of the people, which your catalog should have as a location.
       * The default is `people`.
       * @visibility backend
       */
      path?: string;
    };

    /**
     * The Google Cloud Storage bucket that people are in, instead of `catalogRepo`. It
     * is read and changed with the credentials in `gcs`.
     */
    catalogBucket?: {
      /**
       * The name of the bucket. It has to be in `gcs.buckets` too, without `http`.
       * @visibility backend
       */
      name: string;

      /**
       * The folder of the people, which a provider in `catalog.providers.gcs` should
       * read. It is relative to the bucket's `prefix` in `gcs.buckets`. The default is
       * `people`.
       * @visibility backend
       */
      path?: string;
    };

    /**
     * The search for social profiles, which the worker in temporal/sherlock-worker
     * does. It needs a connection in `temporal.connections`.
     */
    search?: {
      /**
       * Names of the sites to search, as in the worker's sites.json. The default is
       * all of them.
       * @visibility backend
       */
      sites?: string[];

      /**
       * The Temporal namespace. The default is `default`.
       * @visibility backend
       */
      namespace?: string;

      /**
       * The task queue of the worker. The default is `sherlock`.
       * @visibility backend
       */
      taskQueue?: string;
    };
  };
}
