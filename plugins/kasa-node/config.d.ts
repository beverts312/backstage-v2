import { HumanDuration } from '@backstage/types';

export interface Config {
  /**
   * TP-Link Kasa plugs, power strips, wall switches and dimmers. The devices are
   * those in the catalog.
   */
  kasa?: {
    /**
     * How often each device is asked for its state, from 2 seconds to 1 hour.
     * The default is 10 seconds.
     * @visibility backend
     */
    pollInterval?: HumanDuration | string;
  };
}
