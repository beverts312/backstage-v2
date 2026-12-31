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
import useAsyncRetry from 'react-use/lib/useAsyncRetry';
import { Places } from './listing';

const titleOf = (entity: Entity) =>
  entityPresentationSnapshot(entity).primaryTitle;

const targetsOf = (entity: Entity, relation: string) =>
  (entity.relations ?? [])
    .filter(({ type }) => type === relation)
    .map(({ targetRef }) => targetRef);

/**
 * Where entities are. The names of rooms and outdoor places are their titles, and those with
 * the same title also have the one of their building.
 */
export function toPlaces(places: Entity[]): Places {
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
  const namesOf = new Map<string, string[]>();
  for (const room of rooms) {
    const title = titleOf(room);
    const building = targetsOf(room, RELATION_PART_OF)
      .map(ref => buildings.get(ref))
      .find(Boolean);
    const isShared = counts.get(title.toLocaleLowerCase())! > 1;
    const name = isShared && building ? `${title} (${building})` : title;
    for (const ref of targetsOf(room, RELATION_HAS_PART)) {
      namesOf.set(ref, [...new Set([...(namesOf.get(ref) ?? []), name])]);
    }
  }
  const refsOf = new Map<string, string[]>();
  for (const place of places) {
    for (const ref of targetsOf(place, RELATION_HAS_PART)) {
      refsOf.set(ref, [...(refsOf.get(ref) ?? []), stringifyEntityRef(place)]);
    }
  }
  return {
    namesOf,
    refsOf,
    rooms: rooms.map(room => ({
      ref: stringifyEntityRef(room),
      title: titleOf(room),
    })),
  };
}

/** Where entities are, by the places of the places plugin. */
export function usePlaces() {
  const catalogApi = useApi(catalogApiRef);
  const { value, error, loading, retry } = useAsyncRetry(async () => {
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
    return toPlaces(items);
  }, [catalogApi]);
  // While it loads again, what there was before stays.
  return { places: value, error, isLoading: loading && !value, reload: retry };
}
