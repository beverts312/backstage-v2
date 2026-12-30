import { DEFAULT_NAMESPACE, Entity } from '@backstage/catalog-model';
import { getPlaceSpec } from './entity';
import { createLayoutSchemas, formatIssues } from './schemas';
import {
  BuildingItem,
  Floor,
  ItemPosition,
  Opening,
  PlaceItem,
  PlaceSpec,
  PlaceUnits,
  Point,
  Size,
} from './types';

/** How big a floor is and where, by its ID in the building's spec. @public */
export type FloorLayout = Pick<Floor, 'id' | 'height' | 'elevation'>;

/**
 * Where something is in a place, and how big it is. It says nothing about
 * whether it is there, which is up to the catalog.
 *
 * @public
 */
export interface ItemLayout {
  /** Entity ref, as `kind:namespace/name`. */
  ref: string;
  position?: ItemPosition;
  size?: Size;
  rotation?: number;
  /** Only in a building. Set if there is a position. */
  floor?: string;
}

/**
 * Where a place is, how big it is, and where things are in it. The places
 * backend keeps one for each place. Only the fields of its type can be set.
 *
 * @public
 */
export interface PlaceLayout {
  /** Of a building, for it and all that is in it. The default is `m`. */
  units?: PlaceUnits;
  /** Of a building. */
  floors?: FloorLayout[];
  /** Of a room or outdoor place, in the floor's coordinates. */
  outline?: Point[];
  /** Of a room with an outline. */
  openings?: Opening[];
  /** Of a room, if not that of its floor. */
  height?: number;
  items?: ItemLayout[];
}

/** Each error names the field it is about. @public */
export type PlaceLayoutResult =
  | { success: true; data: PlaceLayout }
  | { success: false; errors: string[] };

/**
 * Validates the layout of a place, by the rules that measurements in a `Place`
 * have. Refs become `kind:namespace/name`.
 *
 * @param place - What it is the layout of. Its own `spec` has to be valid.
 * @public
 */
export function parsePlaceLayout(
  place: Entity,
  layout: unknown,
): PlaceLayoutResult {
  const spec = getPlaceSpec(place);
  if (!spec?.success) {
    return { success: false, errors: spec?.errors ?? ['Not a Place'] };
  }
  const schemas = createLayoutSchemas(
    place.metadata.namespace ?? DEFAULT_NAMESPACE,
    spec.data.type === 'building' ? spec.data.floors.map(({ id }) => id) : [],
  );
  const result = schemas[spec.data.type].safeParse(layout);
  return result.success
    ? { success: true, data: result.data }
    : { success: false, errors: formatIssues('layout', result.error) };
}

const hasLayout = ({ position, size, rotation }: PlaceItem) =>
  position !== undefined || size !== undefined || rotation !== undefined;

/**
 * The measurements in the `spec` of a place, to keep them in the places backend
 * instead. `undefined` if it has none.
 *
 * @public
 */
export function getSpecLayout(spec: PlaceSpec): PlaceLayout | undefined {
  const items = (spec.contents as BuildingItem[]).filter(hasLayout);
  if (spec.type === 'building') {
    const floors = spec.floors
      .filter(
        ({ height, elevation }) =>
          height !== undefined || elevation !== undefined,
      )
      .map(({ id, height, elevation }) => ({ id, height, elevation }));
    return spec.units !== 'm' || floors.length || items.length
      ? { units: spec.units, floors, items }
      : undefined;
  }
  const { outline } = spec;
  if (spec.type === 'outdoor') {
    return outline || items.length ? { outline, items } : undefined;
  }
  const { openings, height } = spec;
  return outline || height !== undefined || items.length
    ? { outline, openings, height, items }
    : undefined;
}

/**
 * The layout of a building without floors that it doesn't have, or no longer, and
 * what is on them. It can't be saved with them.
 *
 * @public
 */
export function dropOtherFloors(
  layout: PlaceLayout,
  floorIds: ReadonlySet<string>,
): PlaceLayout {
  const { floors, items, ...rest } = layout;
  return {
    ...rest,
    ...(floors && { floors: floors.filter(({ id }) => floorIds.has(id)) }),
    ...(items && {
      items: items.filter(
        ({ floor }) => floor === undefined || floorIds.has(floor),
      ),
    }),
  };
}

/**
 * The `spec` of a place with the measurements of its layout, and none of its own.
 * Without a layout, it is returned as it is.
 *
 * What the layout has of floors and things that aren't in the place is left out.
 *
 * @param alsoThere - Refs of what is in the place without being in its
 *   `contents`, such as by its annotation. Those with a position are added.
 * @public
 */
export function applyLayout<T extends PlaceSpec>(
  spec: T,
  layout: PlaceLayout | undefined,
  alsoThere: string[] = [],
): T {
  if (!layout) {
    return spec;
  }
  const items = new Map(layout.items?.map(item => [item.ref, item]));
  const listed = new Set(spec.contents.map(({ ref }) => ref));
  const refs = [
    ...listed,
    ...new Set(alsoThere.filter(ref => !listed.has(ref) && items.has(ref))),
  ];
  const place: PlaceSpec = spec;
  if (place.type === 'building') {
    const measured = new Map(layout.floors?.map(floor => [floor.id, floor]));
    const isFloor = (floor?: string) =>
      place.floors.some(({ id }) => id === floor);
    const written = new Map(
      place.contents.map(({ ref, floor }) => [ref, floor]),
    );
    return {
      ...place,
      units: layout.units ?? 'm',
      floors: place.floors.map(({ id, title }) => ({
        ...(title !== undefined && { title }),
        ...measured.get(id),
        id,
      })),
      contents: refs.map((ref): BuildingItem => {
        const item = items.get(ref);
        const floor = item?.floor ?? written.get(ref);
        // Its floor is gone, so it is nowhere on the plan.
        const { position, floor: _, ...rest } = item ?? { ref };
        return {
          ...rest,
          ...(isFloor(floor) && { floor, ...(position && { position }) }),
        };
      }),
    } as T;
  }
  const contents = refs.map((ref): PlaceItem => ({ ...items.get(ref), ref }));
  const { outline, height, openings } = layout;
  return (
    place.type === 'room'
      ? { ...place, outline, height, openings: openings ?? [], contents }
      : { ...place, outline, contents }
  ) as T;
}
