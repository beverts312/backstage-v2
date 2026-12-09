import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  pages?: {
    /**
     * Group entity refs whose members may do anything with any page. The
     * pages backend also lets them attach pages to entities they do not own.
     */
    admins?: string[];
    /**
     * The copy of catalog entity owners kept for pages attached to entities.
     */
    entityOwners?: {
      /**
       * How often to refresh it from the catalog. Defaults to every 30
       * minutes, with a 10 minute timeout, starting a minute after the
       * backend.
       */
      schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
    };
  };
}
