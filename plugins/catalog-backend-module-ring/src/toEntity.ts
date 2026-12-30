import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
} from '@backstage/catalog-model';
import {
  RING_DEVICE_ID_ANNOTATION,
  RING_ENTITY_TYPES,
  RingDevice,
} from '@beverts312/backstage-plugin-ring-common';
import {
  Measure,
  SENSOR_ID_ANNOTATION,
  stringifySensorId,
} from '@beverts312/backstage-plugin-sensors-common';
import { createHash } from 'crypto';

const LOCATION = 'ring:account';
const MEASURES: Measure[] = ['motion'];

/**
 * The entity for a doorbell or camera. Everyone who can read the catalog sees it, so it
 * only says what there is, and not whether it is online or what happened. Its name is a hash
 * of the device ID, which stays the same when the device is renamed. The ID itself is too
 * long for a name, and differs by upper and lower case.
 */
export function toEntity(device: RingDevice, owner: string): Entity {
  const { deviceId, name, type } = device;
  const hash = createHash('sha256').update(deviceId).digest('hex').slice(0, 12);
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name: `${RING_ENTITY_TYPES[type]}-${hash}`,
      title: name,
      description: `Ring ${type}`,
      annotations: {
        [ANNOTATION_LOCATION]: LOCATION,
        [ANNOTATION_ORIGIN_LOCATION]: LOCATION,
        [RING_DEVICE_ID_ANNOTATION]: deviceId,
        // As `sensors-backend-module-ring` provides them.
        [SENSOR_ID_ANNOTATION]: stringifySensorId({
          provider: 'ring',
          id: deviceId,
        }),
      },
    },
    spec: { type: RING_ENTITY_TYPES[type], owner, measures: MEASURES },
  };
}
