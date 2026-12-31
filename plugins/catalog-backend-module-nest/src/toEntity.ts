import { Entity } from '@backstage/catalog-model';
import {
  NEST_PROVIDER_ID,
  NestThermostat,
  toNestDevice,
} from '@beverts312/backstage-plugin-nest-node';
import {
  SENSOR_ID_ANNOTATION,
  stringifySensorId,
} from '@beverts312/backstage-plugin-sensors-common';
import {
  createDeviceEntity,
  toDeviceEntityName,
} from '@beverts312/backstage-plugin-smart-home-node';

/**
 * The entity for a thermostat. Its name is a hash of the device ID, so that it stays the
 * same when the thermostat is renamed. The ID itself is too long for a name, and differs
 * by upper and lower case.
 */
export function toEntity(thermostat: NestThermostat, owner: string): Entity {
  const { deviceId, name, room } = thermostat;
  return createDeviceEntity({
    entityName: toDeviceEntityName('nest-thermostat', deviceId),
    provider: NEST_PROVIDER_ID,
    vendor: 'Nest',
    device: toNestDevice(thermostat),
    owner,
    location: 'nest:google',
    description:
      room && room !== name ? `Nest thermostat in ${room}` : 'Nest thermostat',
    annotations: {
      // For `sensors-backend-module-nest`, until the smart home plugin replaces it.
      [SENSOR_ID_ANNOTATION]: stringifySensorId({
        provider: NEST_PROVIDER_ID,
        id: deviceId,
      }),
    },
  });
}
