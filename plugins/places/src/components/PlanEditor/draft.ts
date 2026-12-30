import {
  ItemLayout,
  PlaceLayout,
  PlaceUnits,
  Point,
  getBounds,
  isPointInPolygon,
  roomToFloor,
} from '@beverts312/backstage-plugin-places-common';
import { VersionedLayout } from '../../client';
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
}

/** What there is to edit, as it is saved. */
export interface EditorData {
  views: EditorView[];
  /** The building, whose own items can be edited too. */
  own?: { ref: string; title: string; items: OwnItem[] };
  /** Those of places without one are left out. */
  layouts: VersionedLayout[];
  units?: PlaceUnits;
}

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

/** A plan with the outlines of a draft. */
export function measureView(view: EditorView, draft: Draft): EditorView {
  return {
    ...view,
    rooms: view.rooms.map(room => {
      const layout = draft[room.ref];
      // One on no floor isn't drawn, whatever its layout says.
      return layout && (room.outline || view.drawable?.includes(room.ref))
        ? { ...room, outline: layout.outline, openings: layout.openings }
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

/** Why the changes can't be saved, for each place that is drawn wrong. */
export function getProblems(
  data: EditorData,
  changes: VersionedLayout[],
): { title: string; problem: string }[] {
  const rooms = data.views.flatMap(view => view.rooms);
  return changes.flatMap(({ placeRef, layout: { outline } }) => {
    // What is saved already may stay as it is.
    const isChanged =
      canonical(outline) !== canonical(savedLayout(data, placeRef).outline);
    const problem = outline && isChanged && checkOutline(outline);
    return problem
      ? [
          {
            title: rooms.find(({ ref }) => ref === placeRef)?.title ?? placeRef,
            problem,
          },
        ]
      : [];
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
        const merged: PlaceLayout = {
          units: pick(base.units, mine.units, theirs.units),
          floors: pick(base.floors, mine.floors, theirs.floors),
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
