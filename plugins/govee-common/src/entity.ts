import { Entity } from '@backstage/catalog-model';

/** Govee's ID of the light that an entity stands for. @public */
export const GOVEE_DEVICE_ID_ANNOTATION = 'govee.beverts312.io/device-id';

/** The model of the light, such as `H6199`. @public */
export const GOVEE_MODEL_ANNOTATION = 'govee.beverts312.io/model';

/** The `spec.type` of entities for Govee lights. @public */
export const GOVEE_LIGHT_TYPE = 'govee-light';

/**
 * The device ID of the Govee light that an entity stands for, if its
 * annotation says so.
 *
 * @public
 */
export function getGoveeDeviceId(entity: Entity): string | undefined {
  return entity.metadata.annotations?.[GOVEE_DEVICE_ID_ANNOTATION] || undefined;
}

/** Whether an entity is a Govee light, so can be controlled. @public */
export function isGoveeLight(entity: Entity): boolean {
  return (
    entity.kind.toLocaleLowerCase('en-US') === 'resource' &&
    entity.spec?.type === GOVEE_LIGHT_TYPE &&
    getGoveeDeviceId(entity) !== undefined
  );
}
