import { Entity } from '@backstage/catalog-model';
import { RingDeviceType } from './types';

/** Ring's ID of the device that an entity stands for. @public */
export const RING_DEVICE_ID_ANNOTATION = 'ring.beverts312.io/device-id';

/** The `spec.type` of the entities for each type of device. @public */
export const RING_ENTITY_TYPES: Record<RingDeviceType, string> = {
  camera: 'ring-camera',
  doorbell: 'ring-doorbell',
};

/**
 * The ID of the Ring device that an entity stands for, if its annotation says so.
 *
 * @public
 */
export function getRingDeviceId(entity: Entity): string | undefined {
  return entity.metadata.annotations?.[RING_DEVICE_ID_ANNOTATION] || undefined;
}

/** Whether an entity is a Ring doorbell or camera. @public */
export function isRingDevice(entity: Entity): boolean {
  return (
    entity.kind.toLocaleLowerCase('en-US') === 'resource' &&
    Object.values<unknown>(RING_ENTITY_TYPES).includes(entity.spec?.type) &&
    getRingDeviceId(entity) !== undefined
  );
}
