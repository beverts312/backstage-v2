import {
  Entity,
  RELATION_HAS_PART,
  RELATION_PART_OF,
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
  PlaceSpec,
  RoomSpec,
  getPlaceSpec,
  isPlace,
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
  buildingRef: string,
): Promise<RoomEntity[]> {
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
  const rooms = await getRooms(catalogApi, stringifyEntityRef(building));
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

const placesOf = (entity: Entity) =>
  (entity.relations ?? [])
    .filter(
      ({ type, targetRef }) =>
        type === RELATION_PART_OF && targetRef.startsWith('place:'),
    )
    .map(({ targetRef }) => targetRef);

/** Whether something is in a place. Not for rooms, which have a building. */
export const isInPlace = (entity: Entity) =>
  !isPlace(entity) && placesOf(entity).length > 0;

/** A place that something is in. */
export interface EntityLocation {
  ref: string;
  /** From the building to the place. Floors and missing places have no link. */
  path: { title: string; href?: string }[];
  isMissing?: boolean;
  /** The floor it is on, if the place is on the plan. */
  plan?: { rooms: FloorPlanRoom[]; items: FloorPlanItem[] };
  /** Whether it is itself on the plan, and not just its room. */
  isPlaced?: boolean;
}

/** Entities by ref, with the parsed spec of those that are places. */
async function getPlaces(catalogApi: CatalogApi, refs: string[]) {
  const { items } = refs.length
    ? await catalogApi.getEntitiesByRefs({
        entityRefs: refs,
        fields: ['apiVersion', 'kind', 'metadata', 'spec'],
      })
    : { items: [] };
  const places = new Map<string, { title: string; spec: PlaceSpec }>();
  items.forEach((entity, i) => {
    const parsed = entity && getPlaceSpec(entity);
    if (parsed?.success) {
      places.set(refs[i], { title: titleOf(entity!), spec: parsed.data });
    }
  });
  return places;
}

/**
 * Every place that something is in. Makes two requests, and one more for each
 * building.
 */
export async function getLocations(
  catalogApi: CatalogApi,
  entity: Entity,
  hrefOf: HrefOf,
): Promise<EntityLocation[]> {
  const selfRef = stringifyEntityRef(entity);
  const refs = [...new Set(placesOf(entity))];
  const places = await getPlaces(catalogApi, refs);
  const buildingOf = (ref: string) => {
    const spec = places.get(ref)?.spec;
    return spec?.type === 'room' ? spec.parent : ref;
  };
  const buildingRefs = [
    ...new Set(refs.filter(ref => places.has(ref)).map(buildingOf)),
  ];
  const [buildings, rooms] = await Promise.all([
    getPlaces(
      catalogApi,
      buildingRefs.filter(ref => !places.has(ref)),
    ),
    Promise.all(
      buildingRefs.map(
        async ref => [ref, await getRooms(catalogApi, ref)] as const,
      ),
    ).then(entries => new Map(entries)),
  ]);

  const type = entity.spec?.type;
  const locations = refs.map((ref): EntityLocation => {
    const place = places.get(ref);
    if (!place) {
      const { primaryTitle } = entityPresentationSnapshot(ref);
      return { ref, path: [{ title: primaryTitle }], isMissing: true };
    }
    const { spec } = place;
    const buildingRef = buildingOf(ref);
    const building = places.get(buildingRef) ?? buildings.get(buildingRef);
    const listed = spec.contents.find(item => item.ref === selfRef);
    const item: FloorPlanItem = {
      ...listed,
      ref: selfRef,
      title: titleOf(entity),
      type: typeof type === 'string' ? type : undefined,
    };
    const floorId =
      spec.type === 'room'
        ? spec.floor
        : spec.contents.find(({ ref: other }) => other === selfRef)?.floor;
    const floor =
      building?.spec.type === 'building'
        ? building.spec.floors.find(({ id }) => id === floorId)
        : undefined;

    const isDrawn =
      floor &&
      (spec.type === 'room' ? spec.outline : listed?.position) !== undefined;
    return {
      ref,
      path: [
        {
          title:
            building?.title ??
            entityPresentationSnapshot(buildingRef).primaryTitle,
          href: building && hrefOf(buildingRef),
        },
        ...(floor ? [{ title: floor.title ?? floor.id }] : []),
        ...(spec.type === 'room'
          ? [{ title: place.title, href: hrefOf(ref) }]
          : []),
      ],
      isPlaced: Boolean(listed?.position),
      plan: isDrawn
        ? {
            rooms: (rooms.get(buildingRef) ?? [])
              .filter(room => room.spec.floor === floorId)
              .map(room => ({
                ref: room.ref,
                title: room.title,
                href: hrefOf(room.ref),
                outline: room.spec.outline,
                openings: room.spec.openings,
                items: room.ref === ref ? [item] : [],
              })),
            items: spec.type === 'building' ? [item] : [],
          }
        : undefined,
    };
  });

  // A room says more than just its building.
  const buildingsOfRooms = new Set(
    refs.filter(ref => buildingOf(ref) !== ref).map(buildingOf),
  );
  return locations.filter(
    ({ ref, isPlaced }) => isPlaced || !buildingsOfRooms.has(ref),
  );
}
