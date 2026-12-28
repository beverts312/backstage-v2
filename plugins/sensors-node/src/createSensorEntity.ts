import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
} from '@backstage/catalog-model';
import {
  Measure,
  SENSOR_ID_ANNOTATION,
  SENSOR_TYPE,
  getMeasures,
  stringifySensorId,
} from '@beverts312/backstage-plugin-sensors-common';
import { createHash } from 'crypto';

/** @public */
export interface SensorEntityOptions {
  /** The `id` of the `SensorProvider` that reads it. */
  provider: string;
  /** The provider's own ID of the sensor, which has to stay the same. */
  id: string;
  /** What the owner calls it. */
  title: string;
  /** What it can measure, also if it hasn't yet. */
  measures: Measure[];
  /** Entity ref. */
  owner: string;
  /** Such as its model. */
  description?: string;
  /** More annotations, such as the vendor's own. */
  annotations?: Record<string, string>;
}

/** The longest name that the catalog allows. */
const MAX_NAME = 63;

/**
 * The ID as part of an entity name. One that can't be used as it is, such as as
 * it is long or has capitals, gets a hash, so that no two become the same.
 */
function toNamePart(id: string, maxLength: number): string {
  if (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) && id.length <= maxLength) {
    return id;
  }
  const hash = createHash('sha256').update(id).digest('hex').slice(0, 12);
  const readable = id
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9]+/g, '-')
    // Its end, as long IDs start with what they have in common.
    .slice(-(maxLength - hash.length - 1))
    .replace(/^-|-$/g, '');
  return readable ? `${readable}-${hash}` : hash;
}

/**
 * The entity for a sensor, for a vendor's catalog module. It says what there
 * is, and not what it measures now, so it only changes with the sensor. Its
 * name is from its ID, so that it stays the same when the sensor is renamed.
 *
 * A device that is mainly something else, such as a thermostat, has an entity
 * of its own. Add the annotation and `spec.measures` to that instead.
 *
 * @throws If the IDs or measures are invalid.
 * @public
 */
export function createSensorEntity(options: SensorEntityOptions): Entity {
  const { provider, id, title, owner, description, annotations } = options;
  const location = `${provider}:sensors`;
  const prefix = `${provider}-sensor-`;
  const entity: Entity = {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name: `${prefix}${toNamePart(id, MAX_NAME - prefix.length)}`,
      title,
      ...(description && { description }),
      annotations: {
        ...annotations,
        [ANNOTATION_LOCATION]: location,
        [ANNOTATION_ORIGIN_LOCATION]: location,
        [SENSOR_ID_ANNOTATION]: stringifySensorId({ provider, id }),
      },
    },
    spec: { type: SENSOR_TYPE, owner, measures: options.measures },
  };
  // Each once and in order, so that a vendor's order makes no difference.
  return {
    ...entity,
    spec: { ...entity.spec, measures: getMeasures(entity) },
  };
}
