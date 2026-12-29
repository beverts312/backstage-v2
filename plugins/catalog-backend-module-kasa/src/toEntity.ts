import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
} from '@backstage/catalog-model';
import {
  KASA_DEVICE_ID_ANNOTATION,
  KASA_ENTITY_TYPES,
  KASA_MODEL_ANNOTATION,
  KasaDevice,
  KasaDeviceType,
} from '@beverts312/backstage-plugin-kasa-common';
import { UBIQUITI_CLIENT_MAC_ANNOTATION } from '@beverts312/backstage-plugin-ubiquiti-common';

const LOCATION = 'kasa:local';

const nameOf = (type: KasaDeviceType, deviceId: string) =>
  `${KASA_ENTITY_TYPES[type]}-${deviceId.toLowerCase()}`;

/**
 * The entity for a device or outlet. It says what there is, not whether it is
 * on, so using it does not change the entity. Its name has the device ID, so
 * that it stays the same when the device is renamed.
 */
export function toEntity(device: KasaDevice, owner: string): Entity {
  const { deviceId, macAddress, model, name, outlet, stripId, type } = device;
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name: nameOf(type, deviceId),
      title: name,
      description: stripId
        ? `Outlet ${outlet} of a Kasa ${model}`
        : `Kasa ${model}`,
      annotations: {
        [ANNOTATION_LOCATION]: LOCATION,
        [ANNOTATION_ORIGIN_LOCATION]: LOCATION,
        [KASA_DEVICE_ID_ANNOTATION]: deviceId,
        [KASA_MODEL_ANNOTATION]: model,
        // Outlets have none, as the strip is the client of the network.
        ...(macAddress &&
          !stripId && { [UBIQUITI_CLIENT_MAC_ANNOTATION]: macAddress }),
      },
    },
    spec: {
      type: KASA_ENTITY_TYPES[type],
      owner,
      ...(stripId && {
        dependsOn: [`resource:default/${nameOf('power-strip', stripId)}`],
      }),
    },
  };
}
