import { Entity } from '@backstage/catalog-model';
import {
  RING_PROVIDER_ID,
  RingDevice,
} from '@beverts312/backstage-plugin-ring-common';
import { toRingDeviceDescription } from '@beverts312/backstage-plugin-ring-node';
import {
  createDeviceEntity,
  toDeviceEntityName,
} from '@beverts312/backstage-plugin-smart-home-node';

/**
 * The entity for a doorbell or camera. Everyone who can read the catalog sees it, so it
 * only says what there is, and not whether it is online or what happened. Its name is a hash
 * of the device ID, which stays the same when the device is renamed. The ID itself is too
 * long for a name, and differs by upper and lower case.
 */
export function toEntity(device: RingDevice, owner: string): Entity {
  const { deviceId, type } = device;
  return createDeviceEntity({
    entityName: toDeviceEntityName(`ring-${type}`, deviceId),
    provider: RING_PROVIDER_ID,
    vendor: 'Ring',
    device: toRingDeviceDescription(device),
    owner,
    location: 'ring:account',
    description: `Ring ${type}`,
  });
}
