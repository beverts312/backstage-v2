import { Entity } from '@backstage/catalog-model';

/** Google's ID of the thermostat that an entity stands for. @public */
export const NEST_DEVICE_ID_ANNOTATION = 'nest.beverts312.io/device-id';

/** The `spec.type` of entities for Nest thermostats. @public */
export const NEST_THERMOSTAT_TYPE = 'nest-thermostat';

/**
 * The device ID of the Nest thermostat that an entity stands for, if its
 * annotation says so.
 *
 * @public
 */
export function getNestDeviceId(entity: Entity): string | undefined {
  return entity.metadata.annotations?.[NEST_DEVICE_ID_ANNOTATION] || undefined;
}

/** Whether an entity is a Nest thermostat, so can be controlled. @public */
export function isNestThermostat(entity: Entity): boolean {
  return (
    entity.kind.toLocaleLowerCase('en-US') === 'resource' &&
    entity.spec?.type === NEST_THERMOSTAT_TYPE &&
    getNestDeviceId(entity) !== undefined
  );
}
