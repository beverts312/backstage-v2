import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';
import { HumanDuration } from '@backstage/types';

export interface Config {
  security?: {
    /**
     * The copy of catalog entities, with their owners and the applications they
     * are in.
     */
    catalog?: {
      /**
       * How often to refresh it. Defaults to every 30 minutes, with a 10 minute
       * timeout, starting a minute after the backend.
       */
      schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
      /**
       * How long to keep what is recorded about an entity that is gone from the
       * catalog, in case it comes back. It is hidden meanwhile. Defaults to 30
       * days.
       */
      deleteRemovedAfter?: HumanDuration | string;
    };
    /**
     * How long after a check a policy that passed counts as stale, and no longer
     * as passing. Defaults to 30 days.
     */
    staleAfter?: HumanDuration | string;
    exemptions?: {
      /**
       * The longest that an exemption can last. Its last day counts in full.
       * Defaults to a year.
       */
      maxDuration?: HumanDuration | string;
    };
    /**
     * How long to keep what is only of interest for a while. It is deleted once
     * a day.
     */
    retention?: {
      /**
       * The list of reports that were received, but not their results. Defaults
       * to 90 days.
       */
      reports?: HumanDuration | string;
      /**
       * Findings that are resolved. If one comes back after that, it is a new
       * finding. Defaults to a year.
       */
      resolvedFindings?: HumanDuration | string;
    };
  };
}
