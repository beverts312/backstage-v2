import { Entity } from '@backstage/catalog-model';

/**
 * With the value `true`, the entity is a Kasa device. It also needs its MAC
 * address, in `ubiquiti.beverts312.io/client-mac`.
 *
 * @public
 */
export const KASA_DEVICE_ANNOTATION = 'kasa.beverts312.io/device';

/**
 * What must never be switched: `true` for the device, or the numbers of outlets
 * of a strip, such as `1,3`.
 *
 * @public
 */
export const KASA_PROTECTED_ANNOTATION = 'kasa.beverts312.io/protected';

/** Whether an entity says that it is a Kasa device. @public */
export function isKasaDevice(entity: Entity): boolean {
  return entity.metadata.annotations?.[KASA_DEVICE_ANNOTATION] === 'true';
}
