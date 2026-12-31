import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  protect?: {
    /**
     * How the devices of UniFi Protect are added to the catalog.
     */
    catalog?: {
      /**
       * The entity ref of the group or user that owns the entities, such as
       * `group:default/home`. The default is `unknown`.
       */
      owner?: string;

      /**
       * How often to look for changes that the console didn't tell of. The default is
       * every 30 minutes.
       */
      schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
    };
  };
}
