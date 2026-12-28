import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
} from '@backstage/catalog-model';
import {
  NEST_DEVICE_ID_ANNOTATION,
  NEST_THERMOSTAT_TYPE,
  NestThermostat,
} from '@beverts312/backstage-plugin-nest-common';
import { createHash } from 'crypto';

const LOCATION = 'nest:google';

/**
 * The entity for a thermostat. It says what there is, not what it reports, so
 * using the thermostat does not change it. Its name is a hash of the device ID,
 * so that it stays the same when the thermostat is renamed. The ID itself is
 * too long for a name, and differs by upper and lower case.
 */
export function toEntity(thermostat: NestThermostat, owner: string): Entity {
  const { deviceId, name, room } = thermostat;
  const hash = createHash('sha256').update(deviceId).digest('hex').slice(0, 12);
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name: `nest-thermostat-${hash}`,
      title: name,
      description:
        room && room !== name
          ? `Nest thermostat in ${room}`
          : 'Nest thermostat',
      annotations: {
        [ANNOTATION_LOCATION]: LOCATION,
        [ANNOTATION_ORIGIN_LOCATION]: LOCATION,
        [NEST_DEVICE_ID_ANNOTATION]: deviceId,
      },
    },
    spec: { type: NEST_THERMOSTAT_TYPE, owner },
  };
}
