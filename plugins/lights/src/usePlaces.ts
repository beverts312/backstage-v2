import {
  Entity,
  RELATION_HAS_PART,
  RELATION_PART_OF,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  entityPresentationSnapshot,
} from '@backstage/plugin-catalog-react';
import {
  isBuilding,
  isOutdoor,
  isRoom,
  PLACE_KIND,
} from '@beverts312/backstage-plugin-places-common';
import useAsync from 'react-use/lib/useAsync';

const titleOf = (entity: Entity) =>
  entityPresentationSnapshot(entity).primaryTitle;

const targetsOf = (entity: Entity, relation: string) =>
  (entity.relations ?? [])
    .filter(({ type }) => type === relation)
    .map(({ targetRef }) => targetRef);

/**
 * The titles of the rooms and outdoor places that entities are in, by the ref
 * of the entity. Those with the same title also have the one of their building.
 */
export function toPlacesOf(places: Entity[]): Map<string, string[]> {
  const buildings = new Map(
    places
      .filter(isBuilding)
      .map(place => [stringifyEntityRef(place), titleOf(place)]),
  );
  const rooms = places.filter(place => isRoom(place) || isOutdoor(place));
  const counts = new Map<string, number>();
  for (const room of rooms) {
    const key = titleOf(room).toLocaleLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const placesOf = new Map<string, string[]>();
  for (const room of rooms) {
    const title = titleOf(room);
    const building = targetsOf(room, RELATION_PART_OF)
      .map(ref => buildings.get(ref))
      .find(Boolean);
    const isShared = counts.get(title.toLocaleLowerCase())! > 1;
    const name = isShared && building ? `${title} (${building})` : title;
    for (const ref of targetsOf(room, RELATION_HAS_PART)) {
      placesOf.set(ref, [...new Set([...(placesOf.get(ref) ?? []), name])]);
    }
  }
  return placesOf;
}

/** Where entities are, by the places of the places plugin. */
export function usePlaces() {
  const catalogApi = useApi(catalogApiRef);
  const { value, error, loading } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: PLACE_KIND },
      fields: [
        'apiVersion',
        'kind',
        'metadata.name',
        'metadata.namespace',
        'metadata.title',
        'spec.type',
        'relations',
      ],
    });
    return toPlacesOf(items);
  }, [catalogApi]);
  return { placesOf: value, error, isLoading: loading };
}
