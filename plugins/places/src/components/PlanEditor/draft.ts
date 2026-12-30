import {
  ItemLayout,
  PlaceLayout,
  PlaceUnits,
  Point,
  getBounds,
  isPointInPolygon,
} from '@beverts312/backstage-plugin-places-common';
import { VersionedLayout } from '../../client';
import { FloorPlanItem, FloorPlanProps, FloorPlanRoom } from '../FloorPlan';

/** Something in a building but in none of its rooms. */
export type OwnItem = FloorPlanItem & { floor?: string };

/** A plan that can be edited, such as a floor. */
export interface EditorView extends Pick<FloorPlanProps, 'rooms' | 'building'> {
  id: string;
  title: string;
  /** The floor whose own items can be on it, if it is one. */
  floor?: string;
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
        const itemIn = (layout: PlaceLayout, ref: string) =>
          layout.items?.find(item => item.ref === ref);
        const refs = new Set(
          [theirs, base, mine].flatMap(({ items = [] }) =>
            items.map(({ ref }) => ref),
          ),
        );
        const merged: PlaceLayout = {
          units: pick(base.units, mine.units, theirs.units),
          floors: pick(base.floors, mine.floors, theirs.floors),
          outline: pick(base.outline, mine.outline, theirs.outline),
          openings: pick(base.openings, mine.openings, theirs.openings),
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

/** To the nearest hundredth, so that saved numbers stay readable. */
export const round = (value: number) => Math.round(value * 100) / 100;

function nearestOnSide({ x, y }: Point, from: Point, to: Point): Point {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const along =
    ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy || 1);
  const at = Math.min(1, Math.max(0, along));
  return { x: from.x + at * dx, y: from.y + at * dy };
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
  const distanceTo = (other: Point) =>
    Math.hypot(other.x - point.x, other.y - point.y);
  const [nearest] = outline
    .map((from, i) =>
      nearestOnSide(point, from, outline[(i + 1) % outline.length]),
    )
    .sort((a, b) => distanceTo(a) - distanceTo(b));
  return nearest && distanceTo(nearest) <= tolerance ? nearest : undefined;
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
