import {
  Entity,
  RELATION_HAS_PART,
  RELATION_OWNED_BY,
  RELATION_OWNER_OF,
  RELATION_PART_OF,
  getCompoundEntityRef,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import {
  CatalogProcessor,
  CatalogProcessorEmit,
  LocationSpec,
  processingResult,
} from '@backstage/plugin-catalog-node';
import {
  LOCATED_IN_ANNOTATION,
  getLocatedIn,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';

/**
 * Validates `Place` entities, and emits these relations, each on both ends:
 *
 * - `spec.owner` → `ownedBy` / `ownerOf`
 * - `spec.parent` → the room or outdoor place is `partOf` its building
 * - `spec.contents[]` → each item is `partOf` the place
 * - the `places.beverts312.io/located-in` annotation, on an entity of any
 *   kind → the entity is `partOf` the place
 *
 * @public
 */
export class PlacesProcessor implements CatalogProcessor {
  getProcessorName(): string {
    return 'PlacesProcessor';
  }

  async validateEntityKind(entity: Entity): Promise<boolean> {
    const parsed = getPlaceSpec(entity);
    if (parsed?.success === false) {
      throw new InputError(`Invalid place: ${parsed.errors.join('; ')}`);
    }
    return parsed !== undefined;
  }

  async postProcessEntity(
    entity: Entity,
    location: LocationSpec,
    emit: CatalogProcessorEmit,
  ): Promise<Entity> {
    const selfRef = stringifyEntityRef(entity);
    const relate = (
      source: string,
      type: string,
      reverseType: string,
      target: string,
    ) => {
      const [from, to] = [source, target].map(ref =>
        ref === selfRef ? getCompoundEntityRef(entity) : parseEntityRef(ref),
      );
      emit(processingResult.relation({ source: from, type, target: to }));
      emit(
        processingResult.relation({
          source: to,
          type: reverseType,
          target: from,
        }),
      );
    };
    const putIn = (item: string, place: string, field: string) => {
      if (item === place) {
        emit(
          processingResult.inputError(
            location,
            `${field}: A place can't be in itself`,
          ),
        );
        return;
      }
      relate(item, RELATION_PART_OF, RELATION_HAS_PART, place);
    };

    const parsed = getPlaceSpec(entity);
    if (parsed?.success) {
      const place = parsed.data;
      relate(selfRef, RELATION_OWNED_BY, RELATION_OWNER_OF, place.owner);
      if (place.type !== 'building') {
        putIn(selfRef, place.parent, 'spec.parent');
      }
      place.contents.forEach(({ ref }, i) =>
        putIn(ref, selfRef, `spec.contents.${i}.ref`),
      );
    }

    const annotation = `metadata.annotations.${LOCATED_IN_ANNOTATION}`;
    try {
      const locatedIn = getLocatedIn(entity);
      if (locatedIn) {
        putIn(selfRef, locatedIn, annotation);
      }
    } catch (error) {
      emit(
        processingResult.inputError(
          location,
          `${annotation}: ${(error as Error).message}`,
        ),
      );
    }
    return entity;
  }
}
