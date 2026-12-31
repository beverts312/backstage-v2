import { Entity } from '@backstage/catalog-model';
import { getDeviceSpec } from '@beverts312/backstage-plugin-smart-home-common';
import { RING_PROVIDER_ID } from './constants';

/**
 * The ID of the Ring device that an entity stands for. Undefined if it isn't one.
 *
 * @public
 */
export function getRingDeviceId(entity: Entity): string | undefined {
  const spec = getDeviceSpec(entity);
  return spec?.success && spec.data.provider === RING_PROVIDER_ID
    ? spec.data.deviceId
    : undefined;
}

/** Whether an entity is a Ring doorbell or camera. @public */
export const isRingDevice = (entity: Entity): boolean =>
  getRingDeviceId(entity) !== undefined;
