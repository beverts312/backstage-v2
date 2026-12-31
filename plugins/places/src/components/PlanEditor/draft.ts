import {
  FloorLayout,
  ItemLayout,
  Opening,
  PlaceLayout,
  PlaceUnits,
  Point,
  getBounds,
  isPointInPolygon,
  roomToFloor,
} from '@beverts312/backstage-plugin-places-common';
import { VersionedLayout } from '@beverts312/backstage-plugin-places-react';
import { FloorPlanItem, FloorPlanProps, FloorPlanRoom } from '../FloorPlan';
import {
  Reshape,
  areOverlapping,
  checkOutline,
  distance,
  fitOpenings,
  isMoved,
  nearestOnSide,
  reanchor,
  round,
  sidesOf,
  tidy,
  translate,
} from './outlines';

/** Something in a building but in none of its rooms. */
export type OwnItem = FloorPlanItem & { floor?: string };

/** A plan that can be edited, such as a floor. */
export interface EditorView extends Pick<FloorPlanProps, 'rooms' | 'building'> {
  id: string;
  title: string;
  /** The floor whose own items can be on it, if it is one. */
  floor?: string;
  /**
   * Refs of the places whose outline can be drawn, which are those on a floor.
   * Without it, no outline can be changed, as on the page of one room.
   */
  drawable?: string[];
  /** Outdoors: the floors of the house that is drawn there. */
  levels?: string[];
}

/** What there is to edit, as it is saved. */
export interface EditorData {
  views: EditorView[];
  /** The building, whose own items can be edited too. */
  own?: { ref: string; title: string; items: OwnItem[] };
  /** Those of places without one are left out. */
  layouts: VersionedLayout[];
  units?: PlaceUnits;
  /** Of the building, from bottom to top. */
  floors?: { id: string; title: string }[];
}

/** Without the fields that are `undefined`. */
const withoutEmpty = <T extends object>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as T;

/** The changed layouts, by the ref of their place. */
export type Draft = Record<string, PlaceLayout>;

/** Something on a plan or in its list. */
export interface EditorItem {
  /** Unique, also if the same thing is in two rooms. */
  key: string;
  item: FloorPlanItem;
  /** The place whose layout it is in. */
  placeRef: string;
  placeTitle: string;
  /** Without one, it is the building's own. */
  room?: FloorPlanRoom;
}

export type ItemChange = Partial<Omit<ItemLayout, 'ref'>>;

const savedLayout = (data: EditorData, placeRef: string): PlaceLayout =>
  data.layouts.find(saved => saved.placeRef === placeRef)?.layout ?? {};

/** A thing with where it is in a layout, and nothing of where it was. */
function measureItem<T extends FloorPlanItem>(
  item: T,
  layout: PlaceLayout | undefined,
): T {
  if (!layout) {
    return item;
  }
  const { position, size, rotation, floor, ...rest } = item as OwnItem;
  return {
    ...rest,
    ...layout.items?.find(({ ref }) => ref === item.ref),
  } as unknown as T;
}

/** The units of a draft, in which all of it is. */
export const getUnits = ({ own, units }: EditorData, draft: Draft) =>
  (own && draft[own.ref]?.units) ?? units;

/** A plan with the outlines of a draft. */
export function measureView(
  data: EditorData,
  view: EditorView,
  draft: Draft,
): EditorView {
  const { building, levels } = view;
  return {
    ...view,
    ...(building &&
      levels && {
        building: {
          ...building,
          outlines: data.views
            .filter(
              ({ floor }) => floor !== undefined && levels.includes(floor),
            )
            .flatMap(other => measureView(data, other, draft).rooms)
            .flatMap(({ outline }) => (outline ? [outline] : [])),
        },
      }),
    rooms: view.rooms.map(room => {
      const layout = draft[room.ref];
      // One on no floor isn't drawn, whatever its layout says.
      return layout && (room.outline || view.drawable?.includes(room.ref))
        ? {
            ...room,
            outline: layout.outline,
            openings: layout.openings,
            height: layout.height,
          }
        : room;
    }),
  };
}

/** Everything on a plan, and what could be. */
export function getItems(
  data: EditorData,
  draft: Draft,
  view: EditorView,
): EditorItem[] {
  const inRooms = view.rooms.flatMap(room =>
    (room.items ?? []).map(item => ({
      key: `${room.ref} ${item.ref}`,
      item: measureItem(item, draft[room.ref]),
      placeRef: room.ref,
      placeTitle: room.title,
      room,
    })),
  );
  const { own } = data;
  if (!own || view.floor === undefined) {
    return inRooms;
  }
  return [
    ...inRooms,
    ...own.items
      .map(item => measureItem(item, draft[own.ref]))
      .filter(({ floor }) => floor === undefined || floor === view.floor)
      .map(item => ({
        key: `${own.ref} ${item.ref}`,
        item,
        placeRef: own.ref,
        placeTitle: own.title,
      })),
  ];
}

/** Changes one thing. `undefined` takes a field out. */
export function changeItem(
  data: EditorData,
  draft: Draft,
  { placeRef, item }: Pick<EditorItem, 'placeRef' | 'item'>,
  change: ItemChange,
): Draft {
  const layout = draft[placeRef] ?? savedLayout(data, placeRef);
  const items = layout.items ?? [];
  const before = items.find(({ ref }) => ref === item.ref);
  const after = Object.fromEntries(
    Object.entries({ ref: item.ref, ...before, ...change }).filter(
      ([, value]) => value !== undefined,
    ),
  ) as unknown as ItemLayout;
  // One that says nothing more than its ref is no use.
  const isEmpty = Object.keys(after).length === 1;
  const next = before
    ? items.flatMap(other => {
        if (other !== before) {
          return [other];
        }
        return isEmpty ? [] : [after];
      })
    : [...items, ...(isEmpty ? [] : [after])];
  return { ...draft, [placeRef]: { ...layout, items: next } };
}

/** Things in a place that stay on the floor where they are. */
const reanchorItems = (
  items: ItemLayout[],
  from: Point[] | undefined,
  to: Point[] | undefined,
) =>
  items.map(item =>
    item.position
      ? { ...item, position: reanchor(item.position, from, to) }
      : item,
  );

/** Draws or reshapes a place. What is in it stays where it is on the floor. */
export function reshapePlace(
  data: EditorData,
  draft: Draft,
  placeRef: string,
  reshape: Reshape,
): Draft {
  const layout = draft[placeRef] ?? savedLayout(data, placeRef);
  const { outline: before, openings, items } = layout;
  return {
    ...draft,
    [placeRef]: {
      ...layout,
      outline: reshape.outline,
      ...(items && { items: reanchorItems(items, before, reshape.outline) }),
      ...(openings && {
        openings: fitOpenings(openings, before ?? [], reshape),
      }),
    },
  };
}

/** Moves a place with all that is in it. */
export function movePlace(
  data: EditorData,
  draft: Draft,
  placeRef: string,
  by: Point,
): Draft {
  const layout = draft[placeRef] ?? savedLayout(data, placeRef);
  const { outline, openings } = layout;
  return {
    ...draft,
    [placeRef]: {
      ...layout,
      ...(outline && { outline: translate(outline, by) }),
      ...(openings && {
        openings: openings.map(opening => {
          const [from, to] = translate([opening.from, opening.to], by);
          return { ...opening, from, to };
        }),
      }),
    },
  };
}

/**
 * Takes a place off the plan, with its doors and windows, which can't be without
 * walls. Where things are in it is kept, for when it is drawn again.
 */
export function removeOutline(
  data: EditorData,
  draft: Draft,
  placeRef: string,
): Draft {
  const { outline, openings, ...rest } =
    draft[placeRef] ?? savedLayout(data, placeRef);
  return { ...draft, [placeRef]: rest };
}

/** The doors and windows that a change took away, of which there were some. */
export function getLost(
  data: EditorData,
  draft: Draft,
  placeRef: string,
  reshape: Reshape | undefined,
): Opening[] {
  const { outline, openings = [] } =
    draft[placeRef] ?? savedLayout(data, placeRef);
  return openings.filter(
    opening =>
      !reshape || (outline && !fitOpenings([opening], outline, reshape).length),
  );
}

/** Changes the layout of a place. `undefined` takes a field out. */
export function changePlace(
  data: EditorData,
  draft: Draft,
  placeRef: string,
  change: Pick<PlaceLayout, 'openings' | 'height'>,
): Draft {
  const layout = draft[placeRef] ?? savedLayout(data, placeRef);
  return { ...draft, [placeRef]: withoutEmpty({ ...layout, ...change }) };
}

/** The floors of the building, with their heights. */
export function getFloors(data: EditorData, draft: Draft) {
  const { own, floors = [] } = data;
  const measured = own && (draft[own.ref] ?? savedLayout(data, own.ref)).floors;
  return floors.map(floor => ({
    ...measured?.find(({ id }) => id === floor.id),
    ...floor,
  }));
}

/** Changes how high a floor is. `undefined` takes a field out. */
export function changeFloor(
  data: EditorData,
  draft: Draft,
  floorId: string,
  change: Partial<Omit<FloorLayout, 'id'>>,
): Draft {
  const { ref } = data.own!;
  const layout = draft[ref] ?? savedLayout(data, ref);
  return {
    ...draft,
    [ref]: {
      ...layout,
      floors: getFloors(data, draft).flatMap(({ id, height, elevation }) => {
        const floor = withoutEmpty({
          id,
          height,
          elevation,
          ...(id === floorId && change),
        });
        // One that says nothing more than its ID is no use.
        return Object.keys(floor).length > 1 ? [floor] : [];
      }),
    },
  };
}

const METERS = { m: 1, ft: 0.3048 };

/** The same length in other units, with no more digits than are of use. */
export const convertLength = (
  length: number,
  from: PlaceUnits,
  to: PlaceUnits,
) => (from === to ? length : tidy((length * METERS[from]) / METERS[to]));

function convertLayout(
  layout: PlaceLayout,
  convert: (length: number) => number,
): PlaceLayout {
  const maybe = (length: number | undefined) =>
    length === undefined ? undefined : convert(length);
  const point = ({ x, y }: Point): Point => ({ x: convert(x), y: convert(y) });
  return withoutEmpty({
    ...layout,
    height: maybe(layout.height),
    outline: layout.outline?.map(point),
    openings: layout.openings?.map(opening => ({
      ...opening,
      from: point(opening.from),
      to: point(opening.to),
    })),
    floors: layout.floors?.map(floor =>
      withoutEmpty({
        ...floor,
        height: maybe(floor.height),
        elevation: maybe(floor.elevation),
      }),
    ),
    items: layout.items?.map(item =>
      withoutEmpty({
        ...item,
        position:
          item.position &&
          withoutEmpty({ ...point(item.position), z: maybe(item.position.z) }),
        size: item.size && {
          width: convert(item.size.width),
          depth: convert(item.size.depth),
        },
      }),
    ),
  });
}

/**
 * Changes the units of the building.
 *
 * @param isConverted - Whether everything stays as big as it is, so that all
 *   numbers change. Otherwise the numbers stay.
 */
export function changeUnits(
  data: EditorData,
  draft: Draft,
  units: PlaceUnits,
  isConverted: boolean,
): Draft {
  const { ref } = data.own!;
  const from = getUnits(data, draft) ?? 'm';
  const all: Draft = {
    ...Object.fromEntries(
      data.layouts.map(({ placeRef, layout }) => [placeRef, layout]),
    ),
    ...draft,
  };
  const next = isConverted
    ? Object.fromEntries(
        Object.entries(all).map(([placeRef, layout]) => [
          placeRef,
          convertLayout(layout, length => convertLength(length, from, units)),
        ]),
      )
    : draft;
  return {
    ...next,
    [ref]: { ...(next[ref] ?? savedLayout(data, ref)), units },
  };
}

/** Whether there is a number for which units matter. */
export const hasMeasurements = (data: EditorData, draft: Draft) =>
  [...data.layouts.map(({ layout }) => layout), ...Object.values(draft)].some(
    ({ outline, height, floors, items }) =>
      outline ||
      height !== undefined ||
      floors?.length ||
      items?.some(({ position, size }) => position || size),
  );

/** The same text for what means the same. */
function canonical(value: unknown): string {
  return (
    JSON.stringify(value, (_key, part) => {
      if (Array.isArray(part)) {
        return part.length && part.every(entry => entry?.ref)
          ? [...part].sort((a, b) => a.ref.localeCompare(b.ref))
          : part;
      }
      return part && typeof part === 'object'
        ? Object.fromEntries(
            Object.entries(part)
              .filter(([, field]) => !Array.isArray(field) || field.length)
              .sort(([a], [b]) => a.localeCompare(b)),
          )
        : part;
    }) ?? ''
  );
}

/** What there is to save, with the versions that they are changes of. */
export function getChanges(data: EditorData, draft: Draft): VersionedLayout[] {
  return Object.entries(draft).flatMap(([placeRef, layout]) =>
    canonical(layout) === canonical(savedLayout(data, placeRef))
      ? []
      : [
          {
            placeRef,
            version:
              data.layouts.find(saved => saved.placeRef === placeRef)
                ?.version ?? 0,
            layout,
          },
        ],
  );
}

const NO_HEIGHT = 'Its height has to be more than 0.';

/** Why the changes can't be saved, for each place that is drawn wrong. */
export function getProblems(
  data: EditorData,
  changes: VersionedLayout[],
): { title: string; problem: string }[] {
  const rooms = data.views.flatMap(view => view.rooms);
  return changes.flatMap(({ placeRef, layout }) => {
    const { outline, height, floors = [] } = layout;
    // What is saved already may stay as it is.
    const isChanged =
      canonical(outline) !== canonical(savedLayout(data, placeRef).outline);
    const problem = outline && isChanged && checkOutline(outline);
    const title = rooms.find(({ ref }) => ref === placeRef)?.title ?? placeRef;
    return [
      ...(problem ? [{ title, problem }] : []),
      ...(height !== undefined && height <= 0
        ? [{ title, problem: NO_HEIGHT }]
        : []),
      ...floors
        .filter(floor => floor.height !== undefined && floor.height <= 0)
        .map(({ id }) => ({
          title: data.floors?.find(floor => floor.id === id)?.title ?? id,
          problem: NO_HEIGHT,
        })),
    ];
  });
}

/** What looks wrong on a plan, but can be saved. */
export function getWarnings(
  { rooms }: Pick<EditorView, 'rooms'>,
  items: EditorItem[],
): { overlaps: [string, string][]; outside: EditorItem[] } {
  // A patio can be in a yard, and a yard around the house.
  const indoors = rooms.filter(room => room.outline && !room.isOutdoor);
  return {
    overlaps: indoors.flatMap((room, i) =>
      indoors
        .slice(i + 1)
        .filter(other => areOverlapping(room.outline!, other.outline!))
        .map((other): [string, string] => [room.title, other.title]),
    ),
    outside: items.filter(
      ({ item: { position }, room }) =>
        position &&
        room?.outline &&
        // On a wall is inside, also if it was rounded.
        !dropIn(room.outline, roomToFloor(position, room.outline), 0.02),
    ),
  };
}

/**
 * Whether changes can go on top of what someone else saved. If the units changed,
 * the numbers of both can't be told apart, and would be mixed.
 */
export const canRebase = (from: EditorData, to: EditorData, draft: Draft) =>
  (from.units ?? 'm') === (to.units ?? 'm') &&
  (getUnits(from, draft) ?? 'm') === (from.units ?? 'm');

/**
 * Puts changes on top of what someone else saved in the meantime. Only what was
 * changed here replaces theirs: each thing by itself, and each other field.
 */
export function rebase(from: EditorData, to: EditorData, draft: Draft): Draft {
  const places = new Set([
    ...to.views.flatMap(({ rooms }) => rooms.map(({ ref }) => ref)),
    ...(to.own ? [to.own.ref] : []),
  ]);
  const pick = <T>(base: T, mine: T, theirs: T) =>
    canonical(base) === canonical(mine) ? theirs : mine;
  return Object.fromEntries(
    Object.entries(draft)
      // Nothing can be saved for one that is gone.
      .filter(([placeRef]) => places.has(placeRef))
      .map(([placeRef, mine]) => {
        const base = savedLayout(from, placeRef);
        const theirs = savedLayout(to, placeRef);
        const outline = pick(base.outline, mine.outline, theirs.outline);
        // As if they were all in the new outline, so that only what was moved
        // on the floor counts as changed.
        const itemIn = (layout: PlaceLayout, ref: string) => {
          const items = (layout.items ?? []).filter(item => item.ref === ref);
          const isReshaped =
            layout.outline && outline && !isMoved(layout.outline, outline);
          return (
            isReshaped ? reanchorItems(items, layout.outline, outline) : items
          ).at(0);
        };
        const openings = (layout: PlaceLayout) => {
          if (!layout.openings || !layout.outline || !outline) {
            return undefined;
          }
          return canonical(layout.outline) === canonical(outline)
            ? layout.openings
            : fitOpenings(layout.openings, layout.outline, { outline });
        };
        const refs = new Set(
          [theirs, base, mine].flatMap(({ items = [] }) =>
            items.map(({ ref }) => ref),
          ),
        );
        const floorIn = (layout: PlaceLayout, id: string) =>
          layout.floors?.find(floor => floor.id === id);
        const known = [theirs, base, mine].flatMap(layout =>
          (layout.floors ?? []).map(({ id }) => id),
        );
        const floors = [
          ...new Set([...(to.floors ?? []).map(({ id }) => id), ...known]),
        ].flatMap(
          id =>
            pick(floorIn(base, id), floorIn(mine, id), floorIn(theirs, id)) ??
            [],
        );
        const merged: PlaceLayout = {
          units: pick(base.units, mine.units, theirs.units),
          floors: floors.length ? floors : undefined,
          outline,
          openings: pick(openings(base), openings(mine), openings(theirs)),
          height: pick(base.height, mine.height, theirs.height),
          items: [...refs].flatMap(
            ref =>
              pick(itemIn(base, ref), itemIn(mine, ref), itemIn(theirs, ref)) ??
              [],
          ),
        };
        return [
          placeRef,
          Object.fromEntries(
            Object.entries(merged).filter(([, value]) => value !== undefined),
          ),
        ];
      }),
  );
}

/**
 * Where something ends up that is dropped on a point: there if it is in the
 * outline, or on the nearest wall if that is within `tolerance`, as it is hard to
 * hit exactly. All in the floor's coordinates.
 */
export function dropIn(
  outline: Point[],
  point: Point,
  tolerance: number,
): Point | undefined {
  if (isPointInPolygon(point, outline)) {
    return point;
  }
  const [nearest] = sidesOf(outline)
    .map(([from, to]) => nearestOnSide(point, from, to))
    .sort((a, b) => distance(a, point) - distance(b, point));
  return nearest && distance(nearest, point) <= tolerance ? nearest : undefined;
}

/**
 * The change that puts something at a point of the floor. `undefined` if it can't
 * be there, as it is in a room that is elsewhere or has no outline.
 */
export function moveTo(
  { item, room }: Pick<EditorItem, 'item' | 'room'>,
  view: Pick<EditorView, 'floor'>,
  point: Point,
  tolerance: number,
): ItemChange | undefined {
  const keepHeight = item.position?.z !== undefined && { z: item.position.z };
  if (!room) {
    return view.floor === undefined
      ? undefined
      : {
          position: { x: round(point.x), y: round(point.y), ...keepHeight },
          floor: view.floor,
        };
  }
  const place = room.outline && dropIn(room.outline, point, tolerance);
  if (!place) {
    return undefined;
  }
  const corner = getBounds(room.outline!)!;
  return {
    position: {
      x: round(place.x - corner.x),
      y: round(place.y - corner.y),
      ...keepHeight,
    },
  };
}
