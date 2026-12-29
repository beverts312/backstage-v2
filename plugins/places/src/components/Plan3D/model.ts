import {
  PlaceUnits,
  Point,
  getArea,
  getBounds,
  isPointInPolygon,
  roomToFloor,
} from '@beverts312/backstage-plugin-places-common';
import { FloorPlanItem, FloorPlanRoom } from '../FloorPlan';

/*
 * What a 3D view shows. Nothing here or in the files that it uses needs WebGL, so
 * that it can be tested. Like in 2D, `x` goes right and `y` goes down the plan. `z`
 * goes up, and everything is in the building's units.
 */

/** A floor with a height, or a single room. */
export interface Floor3D {
  /** Of its floor. */
  elevation: number;
  height: number;
  rooms: FloorPlanRoom[];
  /** In none of its rooms. */
  items?: FloorPlanItem[];
  /**
   * The name of the building, if its rooms are only there to show where it is.
   */
  building?: string;
}

export interface Model3D {
  units: PlaceUnits;
  floors: Floor3D[];
  /** Such as yards, each level with a floor. */
  outdoors?: { elevation: number; place: FloorPlanRoom }[];
}

export interface Point3D extends Point {
  z: number;
}

/** The flat ground of a room or outdoor place. */
export interface Surface {
  /** Unless it only shows where the building is. */
  room?: FloorPlanRoom;
  outline: Point[];
  z: number;
  isOutdoor: boolean;
}

/** Something in a room or on a floor. */
export interface Placed {
  /** Unique, also if the same thing is in two rooms. */
  key: string;
  item: FloorPlanItem;
  /** The ref of the room it is in. */
  room?: string;
  /** Where it is, on its box if it has one. */
  position: Point3D;
  /** How high the floor below it is. */
  floor: number;
}

export interface Label {
  /** The ref of the room, if it is of one. */
  room?: string;
  text: string;
  position: Point3D;
}

/** How many of the building's units are in a meter. */
export const perMeter = (units: PlaceUnits) => (units === 'ft' ? 3.28084 : 1);

/** How high something is drawn that has a size, in meters. */
export const BOX_HEIGHT = 0.4;
/** Between things that are at the same height, so that they don't flicker. */
const GAP = 0.02;

/**
 * A point in the middle of a shape, or of its widest part if that is outside or
 * where something else is.
 */
export function middleOf(outline: Point[], others: Point[][] = []): Point {
  const { x, y, width, depth } = getBounds(outline)!;
  const center = { x: x + width / 2, y: y + depth / 2 };
  const isFree = (point: Point) =>
    isPointInPolygon(point, outline) &&
    !others.some(other => isPointInPolygon(point, other));
  if (isFree(center)) {
    return center;
  }
  const steps = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
  const candidates = steps.flatMap(across =>
    steps.map(down => ({ x: x + across * width, y: y + down * depth })),
  );
  const toEdge = (point: Point) =>
    Math.min(
      ...[outline, ...others].flatMap(shape =>
        shape.map((a, i) => {
          const b = shape[(i + 1) % shape.length];
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const along =
            ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy);
          const t = Math.min(1, Math.max(0, along || 0));
          return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
        }),
      ),
    );
  return candidates
    .filter(isFree)
    .reduce(
      (best, point) => (toEdge(point) > toEdge(best) ? point : best),
      outline[0],
    );
}

/** The ground of every room and outdoor place. */
export function getSurfaces({ units, floors, outdoors = [] }: Model3D) {
  const gap = GAP * perMeter(units);
  const indoors = floors.flatMap(({ rooms, elevation, building }) =>
    rooms.flatMap((room): Surface[] =>
      room.outline
        ? [
            {
              room: building === undefined ? room : undefined,
              outline: room.outline,
              z: elevation,
              isOutdoor: false,
            },
          ]
        : [],
    ),
  );
  // Below the building, which they may go under, and a yard below its patio.
  const outside = outdoors
    .flatMap(({ place, elevation }) =>
      place.outline ? [{ place, elevation, outline: place.outline }] : [],
    )
    .sort((a, b) => getArea(a.outline) - getArea(b.outline))
    .map(
      ({ place, elevation, outline }, i): Surface => ({
        room: place,
        outline,
        z: elevation - gap * (i + 1),
        isOutdoor: true,
      }),
    );
  return [...indoors, ...outside];
}

/** Everything that has a position. */
export function getPlaced({ units, floors, outdoors = [] }: Model3D): Placed[] {
  const place = (
    item: FloorPlanItem,
    elevation: number,
    room?: FloorPlanRoom,
  ): Placed[] => {
    const { position, size } = item;
    if (!position || (room && !room.outline)) {
      return [];
    }
    const box = size ? BOX_HEIGHT * perMeter(units) : 0;
    return [
      {
        key: `${room?.ref ?? ''} ${item.ref}`,
        item,
        room: room?.ref,
        position: {
          ...(room ? roomToFloor(position, room.outline!) : position),
          z: elevation + (position.z ?? 0) + box,
        },
        floor: elevation,
      },
    ];
  };
  const inRoom = (room: FloorPlanRoom, elevation: number) =>
    (room.items ?? []).flatMap(item => place(item, elevation, room));
  return [
    ...floors.flatMap(({ rooms, items = [], elevation, building }) =>
      building === undefined
        ? [
            ...rooms.flatMap(room => inRoom(room, elevation)),
            ...items.flatMap(item => place(item, elevation)),
          ]
        : [],
    ),
    ...outdoors.flatMap(({ place: yard, elevation }) =>
      inRoom(yard, elevation),
    ),
  ];
}

/** The name of each room and outdoor place, or else of the building. */
export function getLabels(model: Model3D): Label[] {
  const surfaces = getSurfaces(model);
  return [
    ...surfaces.flatMap(({ room, outline, z, isOutdoor }, i): Label[] =>
      room
        ? [
            {
              room: room.ref,
              text: room.title,
              position: {
                // Beside the house or patio in the middle of a yard.
                ...middleOf(
                  outline,
                  isOutdoor
                    ? surfaces.slice(0, i).map(other => other.outline)
                    : [],
                ),
                z,
              },
            },
          ]
        : [],
    ),
    ...model.floors.flatMap(({ building, rooms, elevation }): Label[] => {
      const bounds = getBounds(...rooms.map(({ outline }) => outline ?? []));
      return building !== undefined && bounds
        ? [
            {
              text: building,
              position: {
                x: bounds.x + bounds.width / 2,
                y: bounds.y + bounds.depth / 2,
                z: elevation,
              },
            },
          ]
        : [];
    }),
  ];
}

/** The corners of everything there is, to fit it in view. */
export function getCorners(model: Model3D): Point3D[] {
  return [
    ...model.floors.flatMap(({ rooms, elevation, height }) =>
      rooms.flatMap(room =>
        (room.outline ?? []).flatMap(point => [
          { ...point, z: elevation },
          { ...point, z: elevation + (room.height ?? height) },
        ]),
      ),
    ),
    ...getSurfaces(model).flatMap(({ outline, z }) =>
      outline.map(point => ({ ...point, z })),
    ),
    ...getPlaced(model).map(({ position }) => position),
  ];
}
