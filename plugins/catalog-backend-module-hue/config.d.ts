import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  hue?: {
    /**
     * How what is on the bridges in `hue.bridges` is added to the catalog.
     */
    catalog?: {
      /**
       * The entity ref of the group or user that owns the entities, such as
       * `group:default/home`. The default is `unknown`.
       */
      owner?: string;

      /**
       * How often to compare everything with the bridges. Changes are also
       * picked up as they happen. The default is every 30 minutes.
       */
      schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
    };
  };
}
