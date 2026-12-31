import { ProtectDevice, ProtectMeasure } from './types';

/** The `spec.provider` of the entities, and the ID of the smart home provider. @public */
export const PROTECT_PROVIDER_ID = 'protect';

/**
 * What a device is and can do, as a `DeviceDescription` of the smart home plugins.
 *
 * @public
 */
export interface ProtectDeviceDescription {
  /** `<console>/<Protect's ID>` */
  deviceId: string;
  name: string;
  type: ProtectDevice['type'];
  model?: string;
  capabilities: {
    sensor?: { measures: ProtectMeasure[] };
    camera?: { live: boolean };
  };
}

/**
 * Describes a device, for both its entity and the permissions that it needs. A floodlight
 * is only a sensor: it goes on when someone is there, and more people may see lights.
 *
 * @public
 */
export function describeProtectDevice(
  device: ProtectDevice,
): ProtectDeviceDescription {
  const { console, deviceId, measures, model, name, type } = device;
  return {
    deviceId: `${console}/${deviceId}`,
    name,
    type,
    ...(model && { model }),
    capabilities: {
      ...(measures.length && { sensor: { measures } }),
      ...(type === 'camera' && { camera: { live: false } }),
    },
  };
}
