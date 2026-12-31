import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  describeProtectDevice,
  PROTECT_PROVIDER_ID,
  ProtectDevice,
} from '@beverts312/backstage-plugin-protect-node';
import { DEVICE_KIND } from '@beverts312/backstage-plugin-smart-home-common';
import { createDeviceEntity } from '@beverts312/backstage-plugin-smart-home-node';
import { UBIQUITI_CLIENT_MAC_ANNOTATION } from '@beverts312/backstage-plugin-ubiquiti-common';

/** From Protect's ID, so that it stays the same when a device is renamed. */
const nameOf = ({ deviceId, type }: ProtectDevice) =>
  `protect-${type}-${deviceId}`;

const refOf = (device: ProtectDevice) =>
  stringifyEntityRef({ kind: DEVICE_KIND, name: nameOf(device) });

/** Its recorder, and the camera that a floodlight is paired with. */
const dependenciesOf = (device: ProtectDevice, all: ProtectDevice[]) =>
  device.type === 'recorder'
    ? []
    : all.filter(
        other =>
          other.type === 'recorder' ||
          (other.type === 'camera' && other.deviceId === device.cameraId),
      );

/**
 * The entities for everything on one console. Everyone who can read the catalog sees
 * them, so they only say what there is, and nothing of its state.
 */
export function toEntities(devices: ProtectDevice[], owner: string): Entity[] {
  return devices.map(device => {
    const { console, macAddress, type } = device;
    return createDeviceEntity({
      entityName: nameOf(device),
      provider: PROTECT_PROVIDER_ID,
      // Cameras can be of others, and Protect doesn't say which are.
      vendor: type === 'camera' ? undefined : 'Ubiquiti',
      device: describeProtectDevice(device),
      owner,
      location: `protect:${console}`,
      description: `UniFi Protect ${type}`,
      dependsOn: dependenciesOf(device, devices).map(refOf),
      ...(macAddress && {
        annotations: { [UBIQUITI_CLIENT_MAC_ANNOTATION]: macAddress },
      }),
    });
  });
}
