import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  search?: {
    collators?: {
      /**
       * Indexing of published pages.
       */
      pages?: {
        /**
         * How often to index pages. Defaults to every 10 minutes,
         * with a 15 minute timeout, starting 3 seconds after the backend.
         */
        schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
      };
    };
  };
}
