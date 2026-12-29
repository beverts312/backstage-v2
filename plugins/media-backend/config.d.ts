import { HumanDuration } from '@backstage/types';

export interface Config {
  media?: {
    /**
     * The GitHub repo with the YAML of media assets, to change them in Backstage. It is
     * read and changed with the credentials in `integrations.github`. Repos in
     * `media.ingest[].writeTo` don't need to be here.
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
  };
}
