import { Entity } from '@backstage/catalog-model';
import { KasaDeviceType } from './types';

/** Kasa's ID of the device or outlet that an entity stands for. @public */
export const KASA_DEVICE_ID_ANNOTATION = 'kasa.beverts312.io/device-id';

/** The model of the device, such as `HS220`. @public */
export const KASA_MODEL_ANNOTATION = 'kasa.beverts312.io/model';

/** The `spec.type` of the entity for each type of device. @public */
export const KASA_ENTITY_TYPES: Readonly<Record<KasaDeviceType, string>> = {
  plug: 'kasa-plug',
  'power-strip': 'kasa-power-strip',
  outlet: 'kasa-outlet',
  switch: 'kasa-switch',
  dimmer: 'kasa-dimmer',
};

/**
 * The device ID of the Kasa device or outlet that an entity stands for, if its
 * annotation says so.
 *
 * @public
 */
export function getKasaDeviceId(entity: Entity): string | undefined {
  return entity.metadata.annotations?.[KASA_DEVICE_ID_ANNOTATION] || undefined;
}

/** Whether an entity is a Kasa device or outlet. @public */
export function isKasaDevice(entity: Entity): boolean {
  return (
    entity.kind.toLocaleLowerCase('en-US') === 'resource' &&
    Object.values(KASA_ENTITY_TYPES).includes(String(entity.spec?.type)) &&
    getKasaDeviceId(entity) !== undefined
  );
}
