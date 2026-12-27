import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  ubiquiti?: {
    /**
     * How the sites and devices on the consoles in `ubiquiti.consoles` are
     * added to the catalog.
     */
    catalog?: {
      /**
       * The entity ref of the group or user that owns the entities, such as
       * `group:default/home`. The default is `unknown`.
       */
      owner?: string;

      /**
       * How often to read the consoles. The default is every 30 minutes.
       */
      schedule?: SchedulerServiceTaskScheduleDefinitionConfig;

      /**
       * How often to read the associations files in `ubiquiti.catalogRepo`.
       * The default is every 5 minutes.
       */
      associationsSchedule?: SchedulerServiceTaskScheduleDefinitionConfig;
    };
  };
}
