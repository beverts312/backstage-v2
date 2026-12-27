import {
  Entity,
  RELATION_HAS_PART,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  CatalogApi,
  entityPresentationSnapshot,
} from '@backstage/plugin-catalog-react';
import {
  BuildingSpec,
  PLACE_KIND,
  PlaceItem,
  RoomSpec,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';
import { FloorPlanItem, FloorPlanRoom } from './components/FloorPlan';

/** Where an entity's page is. */
export type HrefOf = (ref: string) => string;

/** What there is to show of a floor, or of a single room. */
export interface PlanContents {
  rooms: FloorPlanRoom[];
  items: FloorPlanItem[];
}

export interface BuildingContents {
  /** From bottom to top. */
  floors: (PlanContents & { id: string; title: string })[];
  /** What isn't on a floor of the building. None of it can be drawn. */
  elsewhere: PlanContents;
  /** Rooms that name a floor the building doesn't have. */
  misplaced: { ref: string; title: string; floor: string }[];
}

export interface RoomEntity {
  entity: Entity;
  ref: string;
  title: string;
  spec: RoomSpec;
}

const titleOf = (entity: Entity) =>
  entityPresentationSnapshot(entity).primaryTitle;

const byTitle = (a: { title: string }, b: { title: string }) =>
  a.title.localeCompare(b.title, undefined, { numeric: true });

/** The rooms of a building, by title. Makes one request. */
export async function getRooms(
  catalogApi: CatalogApi,
  building: Entity,
): Promise<RoomEntity[]> {
  const buildingRef = stringifyEntityRef(building);
  const { items } = await catalogApi.getEntities({
    filter: {
      kind: PLACE_KIND,
      'spec.type': 'room',
      'relations.partOf': buildingRef,
    },
    fields: ['apiVersion', 'kind', 'metadata', 'spec', 'relations'],
  });
  return items
    .flatMap(entity => {
      const parsed = getPlaceSpec(entity);
      return parsed?.success &&
        parsed.data.type === 'room' &&
        parsed.data.parent === buildingRef
        ? [
            {
              entity,
              ref: stringifyEntityRef(entity),
              title: titleOf(entity),
              spec: parsed.data,
            },
          ]
        : [];
    })
    .sort(byTitle);
}

/** What a place lists, and then what only says itself that it is there. */
function getContents<T extends PlaceItem>(
  place: Entity,
  listed: T[],
): (T | PlaceItem)[] {
  const refs = new Set(listed.map(({ ref }) => ref));
  const others = (place.relations ?? [])
    .filter(
      ({ type, targetRef }) =>
        type === RELATION_HAS_PART && !refs.has(targetRef),
    )
    .map(({ targetRef }) => ({ ref: targetRef }));
  return [...listed, ...others];
}

/** Gets the entities of items in one request, to add what a plan shows. */
async function createDescribe(
  catalogApi: CatalogApi,
  items: PlaceItem[],
  hrefOf: HrefOf,
) {
  const refs = [...new Set(items.map(({ ref }) => ref))];
  const { items: found } = refs.length
    ? await catalogApi.getEntitiesByRefs({
        entityRefs: refs,
        fields: [
          'kind',
          'metadata.name',
          'metadata.namespace',
          'metadata.title',
          'spec.type',
          'spec.profile',
        ],
      })
    : { items: [] };
  const entities = new Map(refs.map((ref, i) => [ref, found[i]]));

  return <T extends PlaceItem>(contents: T[]): (T & FloorPlanItem)[] =>
    contents
      .map(item => {
        const entity = entities.get(item.ref);
        if (!entity) {
          const { primaryTitle } = entityPresentationSnapshot(item.ref);
          return { ...item, title: primaryTitle, isMissing: true };
        }
        const type = entity.spec?.type;
        return {
          ...item,
          title: titleOf(entity),
          type: typeof type === 'string' ? type : undefined,
          href: hrefOf(item.ref),
        };
      })
      .sort(byTitle);
}

/**
 * Everything in a building, by floor. Makes two requests, however much is in
 * it: one for the rooms, and one for what is in them and in no room.
 */
export async function getBuildingContents(
  catalogApi: CatalogApi,
  building: Entity,
  spec: BuildingSpec,
  hrefOf: HrefOf,
): Promise<BuildingContents> {
  const rooms = await getRooms(catalogApi, building);
  const roomContents = rooms.map(room =>
    getContents(room.entity, room.spec.contents),
  );
  const roomRefs = new Set(rooms.map(({ ref }) => ref));
  const inRooms = new Set(roomContents.flat().map(({ ref }) => ref));
  const ownContents = getContents(building, spec.contents).filter(
    ({ ref, position }) =>
      !roomRefs.has(ref) &&
      // Its room says more about where it is.
      (position || !inRooms.has(ref)),
  );
  const describe = await createDescribe(
    catalogApi,
    [...roomContents.flat(), ...ownContents],
    hrefOf,
  );

  const floorIds = new Set(spec.floors.map(({ id }) => id));
  const onFloor = (floor: string | undefined): PlanContents => ({
    rooms: rooms.flatMap(({ ref, title, spec: room }, i) => {
      const actual =
        room.floor !== undefined && floorIds.has(room.floor)
          ? room.floor
          : undefined;
      return actual === floor
        ? [
            {
              ref,
              title,
              href: hrefOf(ref),
              // Without a floor, there is nowhere to draw it.
              outline: actual === undefined ? undefined : room.outline,
              openings: room.openings,
              items: describe(roomContents[i]),
            },
          ]
        : [];
    }),
    items: describe(
      ownContents.filter(
        item => ('floor' in item ? item.floor : undefined) === floor,
      ),
    ),
  });

  return {
    floors: spec.floors.map(({ id, title }) => ({
      id,
      title: title ?? id,
      ...onFloor(id),
    })),
    elsewhere: onFloor(undefined),
    misplaced: rooms.flatMap(({ ref, title, spec: { floor } }) =>
      floor === undefined || floorIds.has(floor) ? [] : [{ ref, title, floor }],
    ),
  };
}

/** A room and what is in it. Makes one request at most. */
export async function getRoomContents(
  catalogApi: CatalogApi,
  room: Entity,
  spec: RoomSpec,
  hrefOf: HrefOf,
): Promise<FloorPlanRoom> {
  const contents = getContents(room, spec.contents);
  const describe = await createDescribe(catalogApi, contents, hrefOf);
  return {
    // No link, as this is for the room's own page.
    ref: stringifyEntityRef(room),
    title: titleOf(room),
    outline: spec.outline,
    openings: spec.openings,
    items: describe(contents),
  };
}
