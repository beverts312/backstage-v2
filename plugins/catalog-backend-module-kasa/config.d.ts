import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  kasa?: {
    /**
     * How the devices in `kasa.hosts` are added to the catalog.
     */
    catalog?: {
      /**
       * The entity ref of the group or user that owns the entities, such as
       * `group:default/home`. The default is `unknown`.
       */
      owner?: string;

      /**
       * How often all entities are compared with the devices. Changes that are
       * noticed are followed without this. The default is every 10 minutes.
       */
      schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
    };
  };
}
