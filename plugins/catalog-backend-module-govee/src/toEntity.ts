import { Entity } from '@backstage/catalog-model';
import {
  getGoveeBluetoothMac,
  GOVEE_PROVIDER_ID,
  GoveeLight,
  toGoveeDevice,
} from '@beverts312/backstage-plugin-govee-node';
import { BLUETOOTH_MAC_ANNOTATION } from '@beverts312/backstage-plugin-smart-home-common';
import { createDeviceEntity } from '@beverts312/backstage-plugin-smart-home-node';

/** Its name is from the device ID, so it stays the same when the light is renamed. */
export function toEntity(light: GoveeLight, owner: string): Entity {
  const { deviceId, model } = light;
  const id = deviceId.toLocaleLowerCase('en-US').replace(/[^a-z0-9]/g, '');
  const mac = getGoveeBluetoothMac(deviceId);
  return createDeviceEntity({
    entityName: `govee-light-${id}`,
    provider: GOVEE_PROVIDER_ID,
    vendor: 'Govee',
    device: toGoveeDevice(light),
    owner,
    location: 'govee:cloud',
    description: `Govee ${model}`,
    ...(mac && { annotations: { [BLUETOOTH_MAC_ANNOTATION]: mac } }),
  });
}
