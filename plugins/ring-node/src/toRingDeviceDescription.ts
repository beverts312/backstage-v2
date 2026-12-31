import { RingDevice } from '@beverts312/backstage-plugin-ring-common';
import { DeviceDescription } from '@beverts312/backstage-plugin-smart-home-common';

/**
 * What a doorbell or camera is for the smart home plugin, the same for its entity and its
 * provider.
 *
 * @public
 */
export function toRingDeviceDescription(device: RingDevice): DeviceDescription {
  const { deviceId, hasBattery, name, type } = device;
  return {
    deviceId,
    name,
    type,
    capabilities: {
      camera: { live: true, hasBattery },
      sensor: { measures: ['motion'] },
    },
  };
}
