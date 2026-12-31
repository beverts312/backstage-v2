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
  LayoutInFile,
  OutdoorSpec,
  PLACE_KIND,
  PlaceItem,
  PlaceLayout,
  PlaceSpec,
  PlaceUnits,
  Point,
  RoomSpec,
  applyLayout,
  dropOtherFloors,
  getFloorElevations,
  getPlaceSpec,
  getSpecLayout,
  isPlace,
  parseLayoutFile,
} from '@beverts312/backstage-plugin-places-common';
import { PlacesApi, VersionedLayout } from './client';
import {
  FloorPlanItem,
  FloorPlanProps,
  FloorPlanRoom,
} from './components/FloorPlan';

/** What places are read from. */
export interface PlaceApis {
  catalogApi: CatalogApi;
  /** Or one with the layouts of another time. */
  placesApi: Pick<PlacesApi, 'getLayouts'>;
}

/** Where an entity's page is. */
export type HrefOf = (ref: string) => string;

/** What there is to show of a floor, or of a single room. */
export interface PlanContents {
  /** Or outdoor places. They are never together. */
  rooms: FloorPlanRoom[];
  items: FloorPlanItem[];
}

/** A floor of a building, and what is on it. */
export interface FloorContents extends PlanContents {
  id: string;
  title: string;
  height?: number;
  /** Also if the building doesn't say, unless it can't be told. */
  elevation?: number;
}

export interface BuildingContents {
  units: PlaceUnits;
  /** From bottom to top. */
  floors: FloorContents[];
  /** What isn't on a floor of the building. None of it can be drawn. */
  elsewhere: PlanContents;
  /** What is around the building, if anything is. */
  outdoors?: {
    /** With the ID of the floor that each is level with. */
    places: (FloorPlanRoom & { floor?: string })[];
    /** The rooms of the floors that the places are level with. */
    building: Point[][];
  };
  /** Rooms and outdoor places that name a floor the building doesn't have. */
  misplaced: { ref: string; title: string; floor: string }[];
  /** Why the layouts are missing. What the catalog has is still here. */
  layoutError?: Error;
  /** Measurements that are only in the catalog, to save in the backend. */
  toImport: VersionedLayout[];
  /** All that is shown, wherever it is kept. */
  layouts: VersionedLayout[];
  /** The building, and its rooms and outdoor places. */
  places: { ref: string; title: string }[];
}

/** The layouts of places by ref, or why there are none. */
export interface Layouts {
  get(ref: string): PlaceLayout | undefined;
  /** With its version. */
  find(ref: string): VersionedLayout | undefined;
  error?: Error;
}

interface Part<T> {
  entity: Entity;
  ref: string;
  title: string;
  spec: T;
}

/** What a building consists of, each by title. */
export interface BuildingParts {
  rooms: Part<RoomSpec>[];
  /** Such as yards. */
  outdoors: Part<OutdoorSpec>[];
  /** Those of the building too, which are not in its spec yet. */
  layouts: Layouts;
  toImport: VersionedLayout[];
}

/** Never throws, as there is still a lot to show without them. */
export async function loadLayouts(
  placesApi: PlaceApis['placesApi'],
  refs: string[],
): Promise<Layouts> {
  try {
    const found = await placesApi.getLayouts(refs);
    const layouts = new Map(
      found.map(versioned => [versioned.placeRef, versioned]),
    );
    return {
      get: ref => layouts.get(ref)?.layout,
      find: ref => layouts.get(ref),
    };
  } catch (error) {
    return {
      get: () => undefined,
      find: () => undefined,
      error: error as Error,
    };
  }
}

/** The spec of a place with its layout, and all that says it is there. */
export const measure = <T extends PlaceSpec>(
  entity: Entity,
  spec: T,
  layouts: Layouts,
): T =>
  applyLayout(
    spec,
    layouts.get(stringifyEntityRef(entity)),
    (entity.relations ?? [])
      .filter(({ type }) => type === RELATION_HAS_PART)
      .map(({ targetRef }) => targetRef),
  );

/** What to save for a place that only has measurements in its spec. */
function toImportOf(
  placeRef: string,
  spec: PlaceSpec,
  layouts: Layouts,
): VersionedLayout[] {
  const layout =
    layouts.error || layouts.get(placeRef) ? undefined : getSpecLayout(spec);
  return layout ? [{ placeRef, version: 0, layout }] : [];
}

const titleOf = (entity: Entity) =>
  entityPresentationSnapshot(entity).primaryTitle;

const byTitle = (a: { title: string }, b: { title: string }) =>
  a.title.localeCompare(b.title, undefined, { numeric: true });

const isSpecOf =
  <T extends PlaceSpec['type']>(type: T) =>
  (part: Part<PlaceSpec>): part is Part<Extract<PlaceSpec, { type: T }>> =>
    part.spec.type === type;

/**
 * The rooms and outdoor places of a building, with their layouts. Makes two
 * requests.
 */
export async function getParts(
  { catalogApi, placesApi }: PlaceApis,
  buildingRef: string,
): Promise<BuildingParts> {
  const { items } = await catalogApi.getEntities({
    filter: {
      kind: PLACE_KIND,
      'spec.type': ['room', 'outdoor'],
      'relations.partOf': buildingRef,
    },
    fields: ['apiVersion', 'kind', 'metadata', 'spec', 'relations'],
  });
  const written = items
    .flatMap((entity): Part<PlaceSpec>[] => {
      const parsed = getPlaceSpec(entity);
      return parsed?.success &&
        parsed.data.type !== 'building' &&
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
  const layouts = await loadLayouts(placesApi, [
    buildingRef,
    ...written.map(({ ref }) => ref),
  ]);
  const parts = written.map(part => ({
    ...part,
    spec: measure(part.entity, part.spec, layouts),
  }));
  return {
    rooms: parts.filter(isSpecOf('room')),
    outdoors: parts.filter(isSpecOf('outdoor')),
    layouts,
    toImport: written.flatMap(({ ref, spec }) =>
      toImportOf(ref, spec, layouts),
    ),
  };
}

/** How a plan shows a room or outdoor place, without what is in it. */
const toPlanRoom = (
  { ref, title, spec }: Part<RoomSpec | OutdoorSpec>,
  hrefOf: HrefOf,
): FloorPlanRoom => ({
  ref,
  title,
  href: hrefOf(ref),
  outline: spec.outline,
  ...(spec.type === 'outdoor'
    ? { isOutdoor: true }
    : { openings: spec.openings, height: spec.height }),
});

/** The shape of the building around which outdoor places are drawn. */
const getShape = ({
  rooms,
  outdoors,
}: Pick<BuildingParts, 'rooms' | 'outdoors'>): Point[][] => {
  const floors = new Set(
    outdoors.flatMap(({ spec }) => (spec.outline ? [spec.floor] : [])),
  );
  return rooms.flatMap(({ spec }) =>
    spec.outline && floors.has(spec.floor) ? [spec.outline] : [],
  );
};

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
          'metadata.annotations',
          'spec.type',
          'spec.vendor',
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
        const { type, vendor } = entity.spec ?? {};
        return {
          ...item,
          title: titleOf(entity),
          type: typeof type === 'string' ? type : undefined,
          vendor: typeof vendor === 'string' ? vendor : undefined,
          annotations: entity.metadata.annotations,
          href: hrefOf(item.ref),
        };
      })
      .sort(byTitle);
}

/**
 * Everything in a building, by floor. Makes three requests, however much is in
 * it: for the rooms and outdoor places, for their layouts, and for what is in
 * them and in neither.
 */
export async function getBuildingContents(
  apis: PlaceApis,
  building: Entity,
  written: BuildingSpec,
  hrefOf: HrefOf,
): Promise<BuildingContents> {
  const buildingRef = stringifyEntityRef(building);
  const parts = await getParts(apis, buildingRef);
  const { rooms, outdoors, layouts } = parts;
  const spec = measure(building, written, layouts);
  const contentsOf = new Map(
    [...rooms, ...outdoors].map(({ ref, entity, spec: { contents } }) => [
      ref,
      getContents(entity, contents),
    ]),
  );
  const inParts = [...contentsOf.values()].flat();
  const refsInParts = new Set(inParts.map(({ ref }) => ref));
  const ownContents = getContents(building, spec.contents).filter(
    ({ ref, position }) =>
      !contentsOf.has(ref) &&
      // Its room or yard says more about where it is.
      (position || !refsInParts.has(ref)),
  );
  const describe = await createDescribe(
    apis.catalogApi,
    [...inParts, ...ownContents],
    hrefOf,
  );

  const floorIds = new Set(spec.floors.map(({ id }) => id));
  const actualFloorOf = ({ spec: { floor } }: Part<RoomSpec | OutdoorSpec>) =>
    floor !== undefined && floorIds.has(floor) ? floor : undefined;
  const describePart = (part: Part<RoomSpec | OutdoorSpec>): FloorPlanRoom => ({
    ...toPlanRoom(part, hrefOf),
    // Without a floor, there is nowhere to draw it.
    ...(actualFloorOf(part) === undefined && { outline: undefined }),
    items: describe(contentsOf.get(part.ref) ?? []),
  });
  const onFloor = (floor: string | undefined): PlanContents => ({
    rooms: rooms
      .filter(room => actualFloorOf(room) === floor)
      .map(describePart),
    items: describe(
      ownContents.filter(
        item => ('floor' in item ? item.floor : undefined) === floor,
      ),
    ),
  });

  const elevations = getFloorElevations(spec.floors);
  const toImport = [
    ...toImportOf(buildingRef, written, layouts),
    ...parts.toImport,
  ];
  const places = [
    {
      ref: buildingRef,
      title: entityPresentationSnapshot(building).primaryTitle,
    },
    ...[...rooms, ...outdoors].map(({ ref, title }) => ({ ref, title })),
  ];
  return {
    units: spec.units,
    floors: spec.floors.map(({ id, title, height }) => ({
      id,
      title: title ?? id,
      height,
      elevation: elevations.get(id),
      ...onFloor(id),
    })),
    elsewhere: onFloor(undefined),
    outdoors: outdoors.length
      ? {
          places: outdoors.map(place => ({
            ...describePart(place),
            floor: actualFloorOf(place),
          })),
          building: getShape({
            rooms,
            outdoors: outdoors.filter(
              place => actualFloorOf(place) !== undefined,
            ),
          }),
        }
      : undefined,
    misplaced: [...rooms, ...outdoors].flatMap(
      ({ ref, title, spec: { floor } }) =>
        floor === undefined || floorIds.has(floor)
          ? []
          : [{ ref, title, floor }],
    ),
    layoutError: layouts.error,
    toImport,
    layouts: places.flatMap(({ ref: placeRef }) => {
      const found =
        layouts.find(placeRef) ??
        toImport.find(other => other.placeRef === placeRef);
      if (!found) {
        return [];
      }
      return placeRef === buildingRef
        ? [{ ...found, layout: dropOtherFloors(found.layout, floorIds) }]
        : [found];
    }),
    places,
  };
}

/**
 * A room or outdoor place, and what is in it. Makes one request at most.
 *
 * @param spec - With its layout.
 */
export async function getRoomContents(
  catalogApi: CatalogApi,
  room: Entity,
  spec: RoomSpec | OutdoorSpec,
  hrefOf: HrefOf,
): Promise<FloorPlanRoom> {
  const contents = getContents(room, spec.contents);
  const describe = await createDescribe(catalogApi, contents, hrefOf);
  return {
    ...toPlanRoom(
      {
        entity: room,
        ref: stringifyEntityRef(room),
        title: titleOf(room),
        spec,
      },
      hrefOf,
    ),
    // As this is for the room's own page.
    href: undefined,
    items: describe(contents),
  };
}

/**
 * A room or outdoor place and its building, if that can be found, with their
 * layouts. Makes two requests.
 */
export async function getRoomWithBuilding<T extends RoomSpec | OutdoorSpec>(
  { catalogApi, placesApi }: PlaceApis,
  room: Entity,
  spec: T,
): Promise<{
  spec: T;
  building?: BuildingSpec;
  buildingError?: Error;
  layoutError?: Error;
  /** That of the room, wherever it is kept. */
  layout?: VersionedLayout;
}> {
  const { parent } = spec;
  const roomRef = stringifyEntityRef(room);
  const [layouts, found] = await Promise.all([
    loadLayouts(placesApi, [roomRef, parent]),
    getPlaces(catalogApi, [parent]).then(
      places => ({ spec: places.get(parent)?.spec, error: undefined }),
      error => ({ spec: undefined, error: error as Error }),
    ),
  ]);
  return {
    spec: measure(room, spec, layouts),
    building:
      found.spec?.type === 'building'
        ? applyLayout(found.spec, layouts.get(parent))
        : undefined,
    buildingError: found.error,
    layoutError: layouts.error,
    layout: layouts.find(roomRef) ?? toImportOf(roomRef, spec, layouts)[0],
  };
}

/** The refs of the places that something is in. */
export const placesOf = (entity: Entity) =>
  (entity.relations ?? [])
    .filter(
      ({ type, targetRef }) =>
        type === RELATION_PART_OF && targetRef.startsWith('place:'),
    )
    .map(({ targetRef }) => targetRef);

/** Whether something is in a place. Not for what a building consists of. */
export const isInPlace = (entity: Entity) =>
  !isPlace(entity) && placesOf(entity).length > 0;

/**
 * Words in the `spec.type` of things that are somewhere. Not those that are also for
 * cloud resources, such as `network` or `storage`.
 */
const DEVICE_WORDS =
  /(^|-)(access-point|accessory|bridge|camera|dimmer|doorbell|light|lock|plug|router|sensor|speaker|strip|switch|thermostat)$/;

/** Whether something is a device, such as a thermostat, that is in no place. */
export const isUnplacedDevice = (entity: Entity) => {
  const type = entity.spec?.type;
  return (
    entity.kind.toLowerCase() === 'resource' &&
    typeof type === 'string' &&
    DEVICE_WORDS.test(type.toLowerCase()) &&
    !isInPlace(entity)
  );
};

/**
 * Every place that something can be put in, with a title that also has its building
 * and floor. Makes one request.
 */
export async function getPlaceOptions(
  catalogApi: CatalogApi,
): Promise<{ ref: string; title: string }[]> {
  const { items } = await catalogApi.getEntities({
    filter: { kind: PLACE_KIND },
    fields: ['apiVersion', 'kind', 'metadata', 'spec'],
  });
  const places = new Map(
    items.flatMap(entity => {
      const parsed = getPlaceSpec(entity);
      return parsed?.success
        ? [
            [
              stringifyEntityRef(entity),
              { title: titleOf(entity), spec: parsed.data },
            ] as const,
          ]
        : [];
    }),
  );
  return [...places]
    .map(([ref, { title, spec }]) => {
      if (spec.type === 'building') {
        return { ref, title };
      }
      const building = places.get(spec.parent);
      const floors =
        building?.spec.type === 'building' ? building.spec.floors : [];
      const floor =
        spec.type === 'room'
          ? floors.find(({ id }) => id === spec.floor)
          : undefined;
      const path = [
        building?.title ?? entityPresentationSnapshot(spec.parent).primaryTitle,
        ...(floor ? [floor.title ?? floor.id] : []),
        title,
      ];
      return { ref, title: path.join(' › ') };
    })
    .sort(byTitle);
}

/** A place that something is in. */
export interface EntityLocation {
  ref: string;
  /** From the building to the place. Floors and missing places have no link. */
  path: { title: string; href?: string }[];
  isMissing?: boolean;
  /** The floor it is on, if the place is on the plan. */
  plan?: PlanContents & { building?: FloorPlanProps['building'] };
  /** Whether it is itself on the plan, and not just its room or yard. */
  isPlaced?: boolean;
  /** Why its layout is missing. */
  layoutError?: Error;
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
 * Every place that something is in. Makes two requests, and two more for each
 * building.
 */
export async function getLocations(
  apis: PlaceApis,
  entity: Entity,
  hrefOf: HrefOf,
): Promise<EntityLocation[]> {
  const { catalogApi } = apis;
  const selfRef = stringifyEntityRef(entity);
  const refs = [...new Set(placesOf(entity))];
  const places = await getPlaces(catalogApi, refs);
  const buildingOf = (ref: string) => {
    const spec = places.get(ref)?.spec;
    return spec && spec.type !== 'building' ? spec.parent : ref;
  };
  const buildingRefs = [
    ...new Set(refs.filter(ref => places.has(ref)).map(buildingOf)),
  ];
  const [buildings, parts] = await Promise.all([
    getPlaces(
      catalogApi,
      buildingRefs.filter(ref => !places.has(ref)),
    ),
    Promise.all(
      buildingRefs.map(async ref => [ref, await getParts(apis, ref)] as const),
    ).then(entries => new Map(entries)),
  ]);

  const type = entity.spec?.type;
  const locations = refs.map((ref): EntityLocation => {
    const place = places.get(ref);
    if (!place) {
      const { primaryTitle } = entityPresentationSnapshot(ref);
      return { ref, path: [{ title: primaryTitle }], isMissing: true };
    }
    const buildingRef = buildingOf(ref);
    const layouts = parts.get(buildingRef)?.layouts;
    const spec = applyLayout(place.spec, layouts?.get(ref), [selfRef]);
    const building = places.get(buildingRef) ?? buildings.get(buildingRef);
    const listed = spec.contents.find(item => item.ref === selfRef);
    const item: FloorPlanItem = {
      ...listed,
      ref: selfRef,
      title: titleOf(entity),
      type: typeof type === 'string' ? type : undefined,
    };
    const floorId =
      spec.type === 'building'
        ? spec.contents.find(({ ref: other }) => other === selfRef)?.floor
        : spec.floor;
    const floors =
      building?.spec.type === 'building' ? building.spec.floors : [];
    const floor = floors.find(({ id }) => id === floorId);

    const isDrawn =
      floor &&
      (spec.type === 'building' ? listed?.position : spec.outline) !==
        undefined;
    const isOutdoors = spec.type === 'outdoor';
    const { rooms, outdoors } = parts.get(buildingRef) ?? {
      rooms: [],
      outdoors: [],
    };
    const buildingTitle =
      building?.title ?? entityPresentationSnapshot(buildingRef).primaryTitle;
    // They are all on one plan, whichever floor they are level with.
    const shownOutdoors = outdoors.filter(part =>
      floors.some(({ id }) => id === part.spec.floor),
    );
    const shown = isOutdoors
      ? shownOutdoors
      : rooms.filter(room => room.spec.floor === floorId);
    return {
      ref,
      layoutError: layouts?.error,
      path: [
        {
          title: buildingTitle,
          href: building && hrefOf(buildingRef),
        },
        ...(floor && !isOutdoors ? [{ title: floor.title ?? floor.id }] : []),
        ...(isOutdoors ? [{ title: 'Outdoors' }] : []),
        ...(spec.type === 'building'
          ? []
          : [{ title: place.title, href: hrefOf(ref) }]),
      ],
      isPlaced: Boolean(listed?.position),
      plan: isDrawn
        ? {
            rooms: shown.map(part => ({
              ...toPlanRoom(part, hrefOf),
              items: part.ref === ref ? [item] : [],
            })),
            items: spec.type === 'building' ? [item] : [],
            building: isOutdoors
              ? {
                  title: buildingTitle,
                  outlines: getShape({ rooms, outdoors: shownOutdoors }),
                }
              : undefined,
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

/**
 * Saves the layouts in a file, all or none. Places that are not in the file stay as
 * they are.
 *
 * @returns The refs in the file of what is not in the building.
 */
export async function importLayoutFile(
  placesApi: PlacesApi,
  options: { text: string; buildingRef: string; placeRefs: string[] },
): Promise<{ leftOut: string[] }> {
  const { text, buildingRef, placeRefs } = options;
  const parsed = parseLayoutFile(text, buildingRef);
  if (!parsed.success) {
    throw new Error(parsed.errors.join('; '));
  }
  const isThere = ({ placeRef }: LayoutInFile) => placeRefs.includes(placeRef);
  const versions = new Map(
    (await placesApi.getLayouts(placeRefs)).map(({ placeRef, version }) => [
      placeRef,
      version,
    ]),
  );
  const layouts = parsed.data.filter(isThere).map(({ placeRef, layout }) => ({
    placeRef,
    version: versions.get(placeRef) ?? 0,
    layout,
  }));
  if (!layouts.length) {
    throw new Error('No place in the file is in the building');
  }
  await placesApi.saveLayouts(layouts);
  return {
    leftOut: parsed.data
      .filter(other => !isThere(other))
      .map(({ placeRef }) => placeRef),
  };
}
