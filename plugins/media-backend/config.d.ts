import { HumanDuration } from '@backstage/types';

export interface Config {
  media?: {
    /**
     * The GitHub repo with the YAML of media assets, to change them in Backstage. It is
     * read and changed with the credentials in `integrations.github`.
     */
    catalogRepo?: {
      /**
       * The repo's URL, such as `https://github.com/me/catalog`.
       * @visibility backend
       */
      url: string;
      /**
       * Changes are committed to it, without a pull request. Defaults to `main`.
       * @visibility backend
       */
      branch?: string;
      /**
       * The folder with the assets, at any depth. Nothing outside it is changed.
       * Defaults to `media`.
       * @visibility backend
       */
      path?: string;
    };
    signedUrls?: {
      /**
       * How long a link to a file in a bucket works. Whoever has one can use it
       * until then, also if they lose access to the asset. At most 7 days.
       * Defaults to 60 minutes.
       * @visibility backend
       */
      ttl?: HumanDuration | string;
    };

    /**
     * Temporal workflows that editors can run on assets, by their ID. `proxy`,
     * `thumbnail` and `metadata` are there without any config.
     */
    workflows?: {
      [id: string]: {
        /**
         * Defaults to true.
         * @visibility backend
         */
        enabled?: boolean;
        /**
         * Whether it runs on each imported asset by itself, whoever is in `allow`.
         * Defaults to false. `metadata` shows everyone who can view an asset where it was
         * taken, if the file says so.
         * @visibility backend
         */
        automatic?: boolean;
        /**
         * What people see. Required, except for the built-in ones.
         * @visibility backend
         */
        title?: string;
        /** @visibility backend */
        description?: string;
        /**
         * The Temporal namespace. Defaults to `default`.
         * @visibility backend
         */
        namespace?: string;
        /**
         * Required, except for the built-in ones, which use `media`.
         * @visibility backend
         */
        taskQueue?: string;
        /**
         * The name of the workflow in the worker. Required, except for the built-in ones.
         * @visibility backend
         */
        workflowType?: string;
        /**
         * Entity refs of the users and groups who may run it, if they may edit the asset.
         * Without it, everyone who may edit the asset can.
         * @visibility backend
         */
        allow?: string[];
        /**
         * Which assets it is for, as a filter predicate on their entity, such as
         * `spec.type: video`. The built-in ones are only for assets they can work with,
         * whatever is here.
         * @visibility backend
         */
        filter?: object;
      };
    };
  };
}
