import { Entity } from '@backstage/catalog-model';
import { MEASURES, Measure } from './types';

/**
 * Which sensor an entity stands for, as `<provider>/<the provider's ID>`.
 *
 * @public
 */
export const SENSOR_ID_ANNOTATION = 'sensors.beverts312.io/id';

/** The `spec.type` of entities that are mainly a sensor. @public */
export const SENSOR_TYPE = 'sensor';

/** Which sensor something is, among those of every vendor. @public */
export interface SensorId {
  /** The ID of the provider that reads it, such as `protect`. */
  provider: string;
  /** The provider's own ID of the sensor. It may contain slashes. */
  id: string;
}

const PROVIDER_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Whether something can be the ID of a provider: up to 24 lowercase letters,
 * digits and dashes.
 *
 * @public
 */
export const isSensorProviderId = (value: string) =>
  value.length <= 24 && PROVIDER_ID.test(value);

/**
 * Turns a sensor ID into the value of the annotation.
 *
 * @throws If it can't be read back.
 * @public
 */
export function stringifySensorId({ provider, id }: SensorId): string {
  if (!isSensorProviderId(provider)) {
    throw new TypeError(
      `Sensor provider ID must be up to 24 lowercase letters, digits and dashes: "${provider}"`,
    );
  }
  if (!id || id !== id.trim()) {
    throw new TypeError(
      `Sensor ID must not be empty, or start or end with a space: "${id}"`,
    );
  }
  return `${provider}/${id}`;
}

/**
 * Whether an entity of any kind or type has a sensor that can be read. So also
 * a thermostat, or a camera that detects motion. Its annotation and measures
 * may still be invalid.
 *
 * @public
 */
export function isSensor(entity: Entity): boolean {
  return entity.metadata.annotations?.[SENSOR_ID_ANNOTATION] !== undefined;
}

/**
 * Which sensor an entity stands for, or `undefined` if it is none.
 *
 * @throws If the annotation is malformed. The error names it.
 * @public
 */
export function getSensorId(entity: Entity): SensorId | undefined {
  const value = entity.metadata.annotations?.[SENSOR_ID_ANNOTATION];
  if (value === undefined) {
    return undefined;
  }
  const slash = value.indexOf('/');
  const provider = value.slice(0, Math.max(slash, 0));
  const id = value.slice(slash + 1);
  if (!isSensorProviderId(provider) || !id || id !== id.trim()) {
    throw new TypeError(
      `metadata.annotations.${SENSOR_ID_ANNOTATION}: Must be <provider>/<ID>, such as "protect/1234": "${value}"`,
    );
  }
  return { provider, id };
}

const isMeasure = (value: unknown): value is Measure =>
  MEASURES.some(measure => measure === value);

/**
 * What an entity measures by its `spec.measures`, each once and in the order of
 * `MEASURES`.
 *
 * @throws If there is none, or one that is unknown. The error names the field.
 * @public
 */
export function getMeasures(entity: Entity): Measure[] {
  const value: unknown = entity.spec?.measures;
  const known = `any of ${MEASURES.join(', ')}`;
  if (!Array.isArray(value) || value.length === 0) {
    throw new TypeError(`spec.measures: Must be a list with ${known}`);
  }
  value.forEach((measure: unknown, i) => {
    if (!isMeasure(measure)) {
      throw new TypeError(
        `spec.measures.${i}: Must be ${known}: ${JSON.stringify(measure)}`,
      );
    }
  });
  return MEASURES.filter(measure => value.includes(measure));
}
