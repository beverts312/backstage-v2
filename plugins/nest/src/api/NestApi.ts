import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  NestStateChange,
  NestThermostatList,
  NestThermostatWithState,
} from '@beverts312/backstage-plugin-nest-common';

/**
 * Sees and controls Nest thermostats.
 *
 * @public
 */
export interface NestApi {
  /** Needs `nest.state.read`. */
  listThermostats(): Promise<NestThermostatList>;

  /** Needs `nest.state.read`. */
  getThermostat(deviceId: string): Promise<NestThermostatWithState>;

  /** Gives the new state. Needs `nest.state.control`. */
  changeState(
    deviceId: string,
    change: NestStateChange,
  ): Promise<NestThermostatWithState>;
}

/**
 * The API reference for {@link NestApi}.
 *
 * @public
 */
export const nestApiRef = createApiRef<NestApi>({ id: 'plugin.nest.api' });
