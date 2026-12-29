import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  search?: {
    collators?: {
      /**
       * Indexing of security policies.
       */
      security?: {
        /**
         * How often to index security policies. Defaults to every 10 minutes,
         * with a 15 minute timeout, starting 3 seconds after the backend.
         */
        schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
      };
    };
  };
}
