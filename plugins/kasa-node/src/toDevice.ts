import { DeviceDescription } from '@beverts312/backstage-plugin-smart-home-common';
import { KasaDevice } from './types';

/** The `spec.provider` of the entities of Kasa devices. @public */
export const KASA_PROVIDER_ID = 'kasa';

/** A Kasa device as a device of the smart home plugin. @public */
export function toKasaDevice(device: KasaDevice): DeviceDescription {
  const { deviceId, model, name, type } = device;
  return {
    deviceId,
    name,
    type,
    ...(model && { model }),
    capabilities:
      type === 'dimmer'
        ? { light: { brightness: true, color: false } }
        : { switch: {} },
  };
}
