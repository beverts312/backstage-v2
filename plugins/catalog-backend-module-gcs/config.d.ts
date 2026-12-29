import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  catalog?: {
    providers?: {
      /**
       * Adds entities from YAML files in Google Cloud Storage buckets. Each key
       * is the ID of a provider, which has its own settings.
       */
      gcs?: {
        [id: string]: {
          /**
           * The bucket to scan. It has to be in `gcs.buckets` too.
           */
          bucket: string;

          /**
           * A glob for the files to read, relative to the bucket's `prefix` in
           * `gcs.buckets`. The default is all YAML files, at any depth.
           */
          pattern?: string;

          /**
           * What the files may supply: a kind, or a kind with a `spec.type`.
           * Anything else in them is left out. `catalog.rules` does not apply.
           * The default is `Component`, `System`, `API` and `Resource`.
           * `Location` is refused.
           */
          allow?: Array<string | { kind: string; 'spec.type'?: string }>;

          /**
           * How often to scan. The default is every 10 minutes.
           */
          schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
        };
      };
    };
  };
}
