import { DeviceDescription } from '@beverts312/backstage-plugin-smart-home-common';
import { NestThermostat } from './types';

/** The `spec.provider` of the entities of Nest thermostats. @public */
export const NEST_PROVIDER_ID = 'nest';

/** A thermostat as a device of the smart home plugin. @public */
export function toNestDevice(thermostat: NestThermostat): DeviceDescription {
  const { deviceId, eco, limits, modes, name, room, scale } = thermostat;
  return {
    deviceId,
    name,
    type: 'thermostat',
    capabilities: {
      thermostat: { scale, modes, eco, limits },
      sensor: { measures: ['temperature', 'humidity'] },
    },
    ...(room && { roomHint: room }),
  };
}
