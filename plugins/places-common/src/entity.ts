import {
  DEFAULT_NAMESPACE,
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  LOCATED_IN_ANNOTATION,
  PLACE_API_VERSION,
  PLACE_KIND,
} from './constants';
import { dropIgnored } from './ignored';
import { createPlaceSchemas, formatIssues } from './schemas';
import { PlaceEntity, PlaceSpec } from './types';

/** Whether an entity is a `Place`. Its `spec` may be invalid. @public */
export function isPlace(entity: Entity): entity is PlaceEntity {
  return entity.apiVersion === PLACE_API_VERSION && entity.kind === PLACE_KIND;
}

/** Whether an entity is a `Place` of type `building`. @public */
export function isBuilding(entity: Entity): entity is PlaceEntity {
  return isPlace(entity) && entity.spec?.type === 'building';
}

/** Whether an entity is a `Place` of type `room`. @public */
export function isRoom(entity: Entity): entity is PlaceEntity {
  return isPlace(entity) && entity.spec?.type === 'room';
}

/**
 * Whether an entity is a `Place` of type `outdoor`, such as a yard.
 *
 * @public
 */
export function isOutdoor(entity: Entity): entity is PlaceEntity {
  return isPlace(entity) && entity.spec?.type === 'outdoor';
}

/**
 * The result of {@link getPlaceSpec}. Each error names the field it is about.
 *
 * @public
 */
export type PlaceSpecResult =
  | { success: true; data: PlaceSpec }
  | { success: false; errors: string[] };

/**
 * Validates and reads the `spec` of a place. Returns `undefined` if the entity
 * is not a `Place`.
 *
 * Entity refs become `kind:namespace/name`, with the entity's own namespace if
 * they have none.
 *
 * It has no measurements. They are in the places backend, for
 * {@link applyLayout}. Those that are still written are ignored, and
 * {@link getIgnoredFields} names them.
 *
 * @public
 */
export function getPlaceSpec(entity: Entity): PlaceSpecResult | undefined {
  if (!isPlace(entity)) {
    return undefined;
  }
  const schemas = createPlaceSchemas(
    entity.metadata.namespace ?? DEFAULT_NAMESPACE,
  );
  const type = entity.spec?.type;
  if (type !== 'building' && type !== 'room' && type !== 'outdoor') {
    return {
      success: false,
      errors: ['spec.type: Must be building, room or outdoor'],
    };
  }
  const result = schemas[type].safeParse(dropIgnored(type, entity.spec).spec);
  return result.success
    ? { success: true, data: result.data }
    : {
        success: false,
        errors: formatIssues('spec', result.error),
      };
}

/**
 * The fields of a `Place` that are ignored, such as `spec.outline` or
 * `spec.contents[].position`. They are measurements, which only the places
 * backend has now. Empty if there are none, or if it isn't a `Place`.
 *
 * @public
 */
export function getIgnoredFields(entity: Entity): string[] {
  const type = entity.spec?.type;
  return isPlace(entity) &&
    (type === 'building' || type === 'room' || type === 'outdoor')
    ? dropIgnored(type, entity.spec).ignored
    : [];
}

/**
 * The place that an entity's `places.beverts312.io/located-in` annotation
 * names, as `kind:namespace/name`. The kind defaults to `Place` and the
 * namespace to the entity's own.
 *
 * An entity can also be in a place because the place lists it. The entity's
 * `partOf` relations cover both.
 *
 * @throws If the annotation is not a reference to a place.
 * @public
 */
export function getLocatedIn(entity: Entity): string | undefined {
  const value = entity.metadata.annotations?.[LOCATED_IN_ANNOTATION];
  if (value === undefined) {
    return undefined;
  }
  const ref = stringifyEntityRef(
    parseEntityRef(value, {
      defaultKind: PLACE_KIND,
      defaultNamespace: entity.metadata.namespace ?? DEFAULT_NAMESPACE,
    }),
  );
  if (!ref.startsWith('place:')) {
    throw new TypeError(`${LOCATED_IN_ANNOTATION} must be a Place: ${value}`);
  }
  return ref;
}
