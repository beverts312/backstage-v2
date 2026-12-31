import { NotFoundError } from '@backstage/errors';
import {
  DeviceCapabilities,
  DeviceDescription,
} from '@beverts312/backstage-plugin-smart-home-common';
import { HueResource, HueTargetRef } from './types';

/** The `spec.provider` of the entities of Hue devices. @public */
export const HUE_PROVIDER_ID = 'hue';

const TYPES = {
  bridge: 'bridge',
  light: 'light',
  plug: 'plug',
  accessory: 'accessory',
  room: 'light-group',
  zone: 'light-group',
} as const;

function capabilitiesOf(resource: HueResource): DeviceCapabilities {
  const { capabilities, lights, type } = resource;
  // A room can have only accessories.
  if (!capabilities || lights?.length === 0) {
    return {};
  }
  return type === 'plug' ? { switch: {} } : { light: capabilities };
}

/**
 * What the smart home plugin and the catalog are told of a device, room or zone. Its ID
 * is `<bridge>/<resource ID>`.
 *
 * @public
 */
export function toHueDevice(resource: HueResource): DeviceDescription {
  const { bridge, name, product, resourceId, room, type } = resource;
  return {
    deviceId: `${bridge}/${resourceId}`,
    name,
    type: TYPES[type],
    ...(product && { model: product.modelId }),
    capabilities: capabilitiesOf(resource),
    ...(room && { roomHint: room }),
  };
}

/**
 * What an ID of `toHueDevice` stands for. Throws a `NotFoundError` if it isn't one.
 *
 * @public
 */
export function parseHueDeviceId(deviceId: string): HueTargetRef {
  const [bridge, resourceId, ...more] = deviceId.split('/');
  if (!bridge || !resourceId || more.length) {
    throw new NotFoundError(`Hue has no device '${deviceId}'`);
  }
  return { bridge, resourceId };
}
