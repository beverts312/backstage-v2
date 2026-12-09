import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  search?: {
    collators?: {
      /**
       * Indexing of glossary terms.
       */
      glossary?: {
        /**
         * How often to index glossary terms. Defaults to every 10 minutes,
         * with a 15 minute timeout, starting 3 seconds after the backend.
         */
        schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
      };
    };
  };
}
