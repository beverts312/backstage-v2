import { HumanDuration } from '@backstage/types';

export interface Config {
  /**
   * TP-Link Kasa plugs, power strips, wall switches and dimmers.
   */
  kasa?: {
    /**
     * The IP addresses or host names of the devices, with an optional port. Give
     * each a reserved address in the router. With none, the plugin does nothing.
     * @visibility backend
     */
    hosts?: string[];

    /**
     * Devices that must never be switched, by MAC address. For one outlet of a
     * power strip, add its number, such as `00:00:5e:00:53:32/3`.
     * @visibility backend
     */
    protected?: string[];

    /**
     * How often each device is asked for its state, from 2 seconds to 1 hour.
     * The default is 10 seconds.
     * @visibility backend
     */
    pollInterval?: HumanDuration | string;
  };
}
