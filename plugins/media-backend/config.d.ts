import { HumanDuration } from '@backstage/types';

export interface Config {
  media?: {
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
