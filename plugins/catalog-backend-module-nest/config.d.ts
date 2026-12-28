import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  nest?: {
    /**
     * How the thermostats of the Nest account are added to the catalog.
     */
    catalog?: {
      /**
       * The entity ref of the group or user that owns the entities, such as
       * `group:default/home`. The default is `unknown`.
       */
      owner?: string;

      /**
       * How often to look for changes. Those that `nest.events` tells about are
       * followed without this. The default is every 10 minutes.
       */
      schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
    };
  };
}
