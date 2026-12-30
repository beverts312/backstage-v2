import {
  Opening,
  Point,
  getArea,
  getBounds,
} from '@beverts312/backstage-plugin-places-common';
import { stretchesAt } from '../FloorPlan/layout';

/*
 * The shapes of rooms, and what dragging does to them. All in the floor's
 * coordinates. A side has the index of the corner that it starts from.
 */

/** Less than this is the thickness of a line, in units. */
const HAIR = 0.02;

/** A new outline, and which of its sides each side of the old one is now. */
export interface Reshape {
  outline: Point[];
  /**
   * Without it, they are the same ones if there are as many, or else the nearest.
   * One that is gone is `undefined`.
   */
  sides?: (number | undefined)[];
}

/** To the nearest hundredth, so that saved numbers stay readable. Never -0. */
export const round = (value: number) => Math.round(value * 100) / 100 + 0;

/** Without what adding fractions leaves, so that walls that meet are equal. */
export const tidy = (value: number) => Math.round(value * 1e6) / 1e6 + 0;

const add = (a: Point, b: Point): Point => ({
  x: tidy(a.x + b.x),
  y: tidy(a.y + b.y),
});
const subtract = (a: Point, b: Point): Point => ({
  x: a.x - b.x,
  y: a.y - b.y,
});
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const lengthOf = ({ x, y }: Point) => Math.hypot(x, y);
const isSame = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const isParallel = (a: Point, b: Point) =>
  Math.abs(cross(a, b)) <= 1e-6 * lengthOf(a) * lengthOf(b);

export const distance = (a: Point, b: Point) => lengthOf(subtract(a, b));
export const middleOf = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
export const sidesOf = (outline: Point[]) =>
  outline.map((from, i): [Point, Point] => [
    from,
    outline[(i + 1) % outline.length],
  ]);

export function nearestOnSide(point: Point, from: Point, to: Point): Point {
  const along = subtract(to, from);
  const at = Math.min(
    1,
    Math.max(0, dot(subtract(point, from), along) / (dot(along, along) || 1)),
  );
  return { x: from.x + at * along.x, y: from.y + at * along.y };
}

export const rectangleOf = (a: Point, b: Point): Point[] => {
  const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
};

/** Whether it is an upright rectangle, which has a width and a depth. */
export function isRectangle(outline: Point[]): boolean {
  const bounds = getBounds(outline);
  return (
    bounds !== undefined &&
    outline.length === 4 &&
    outline.every(
      ({ x, y }) =>
        (x === bounds.x || Math.abs(x - bounds.x - bounds.width) < 1e-6) &&
        (y === bounds.y || Math.abs(y - bounds.y - bounds.depth) < 1e-6),
    ) &&
    Math.abs(getArea(outline) - bounds.width * bounds.depth) < 1e-6
  );
}

/** Whether two lines have a point in common. */
function meet([a, b]: [Point, Point], [c, d]: [Point, Point]): boolean {
  const side = (from: Point, to: Point, point: Point) =>
    Math.sign(tidy(cross(subtract(to, from), subtract(point, from))));
  const isOn = (from: Point, to: Point, point: Point) =>
    distance(point, nearestOnSide(point, from, to)) < 1e-6;
  return (
    (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) ||
    isOn(a, b, c) ||
    isOn(a, b, d) ||
    isOn(c, d, a) ||
    isOn(c, d, b)
  );
}

/** Why an outline can't be saved, if it can't. */
export function checkOutline(outline: Point[]): string | undefined {
  if (outline.length < 3) {
    return 'It needs at least three corners.';
  }
  if (getArea(outline) < 1e-6) {
    return 'Its corners are all on one line.';
  }
  const sides = sidesOf(outline);
  const isCrossed = sides.some(([a, b], i) =>
    sides.some(([c, d], j) => {
      if (j <= i) {
        return false;
      }
      // Those next to each other share a corner, but must not turn back.
      if (j === i + 1 || (i === 0 && j === sides.length - 1)) {
        const [first, second] = [subtract(b, a), subtract(d, c)];
        return isParallel(first, second) && dot(first, second) <= 0;
      }
      return meet([a, b], [c, d]);
    }),
  );
  return isCrossed ? 'Its walls cross or touch each other.' : undefined;
}

/** A corner, and the side of the old outline that starts there. */
interface Corner {
  at: Point;
  side?: number;
}

function toReshape(corners: Corner[], count: number): Reshape {
  // Two corners in one place are one.
  const kept = corners.filter(
    ({ at }, i) => !isSame(at, corners[(i + 1) % corners.length].at),
  );
  return {
    outline: kept.map(({ at }) => at),
    sides: Array.from({ length: count }, (_, side) => {
      const index = kept.findIndex(corner => corner.side === side);
      return index < 0 ? undefined : index;
    }),
  };
}

const toCorners = (outline: Point[]): Corner[] =>
  outline.map((at, side) => ({ at, side }));

export const moveCorner = (outline: Point[], index: number, to: Point) =>
  toReshape(
    toCorners(outline).map(corner =>
      corner.side === index ? { ...corner, at: to } : corner,
    ),
    outline.length,
  );

/** In the middle of a side. */
export function addCorner(outline: Point[], side: number): Reshape {
  const middle = middleOf(...sidesOf(outline)[side]);
  const corners = toCorners(outline);
  corners.splice(side + 1, 0, { at: { x: tidy(middle.x), y: tidy(middle.y) } });
  return toReshape(corners, outline.length);
}

export const removeCorner = (outline: Point[], index: number) =>
  toReshape(
    toCorners(outline).filter(({ side }) => side !== index),
    outline.length,
  );

/**
 * Moves a side, and with it the ends of those next to it. Where the wall goes on
 * in a straight line, it gets a step, so that half a wall can be pulled out.
 */
export function moveSide(outline: Point[], side: number, by: Point): Reshape {
  const count = outline.length;
  const end = (side + 1) % count;
  const wall = subtract(outline[end], outline[side]);
  const goesOn = (from: Point, to: Point) =>
    isParallel(wall, subtract(to, from)) && !isParallel(wall, by);
  const stepBefore = goesOn(outline[(side + count - 1) % count], outline[side]);
  const stepAfter = goesOn(outline[end], outline[(side + 2) % count]);
  return toReshape(
    toCorners(outline).flatMap((corner): Corner[] => {
      const moved = { ...corner, at: add(corner.at, by) };
      if (corner.side === side) {
        return stepBefore ? [{ at: corner.at }, moved] : [moved];
      }
      if (corner.side === end) {
        return stepAfter ? [{ at: moved.at }, corner] : [moved];
      }
      return [corner];
    }),
    count,
  );
}

/** Makes a side this long, by moving the one after it. */
export function setLength(
  outline: Point[],
  side: number,
  length: number,
): Reshape {
  const [from, to] = sidesOf(outline)[side];
  const wall = subtract(to, from);
  const factor = length / lengthOf(wall) - 1;
  return moveSide(outline, (side + 1) % outline.length, {
    x: wall.x * factor,
    y: wall.y * factor,
  });
}

/** Gives a rectangle another size. Its top left corner stays. */
export function resizeRectangle(
  outline: Point[],
  size: { width?: number; depth?: number },
): Reshape {
  const { x: left, y: top, width, depth } = getBounds(outline)!;
  return {
    outline: outline.map(({ x, y }) => ({
      x: x === left ? x : tidy(left + (size.width ?? width)),
      y: y === top ? y : tidy(top + (size.depth ?? depth)),
    })),
    sides: outline.map((_, i) => i),
  };
}

export const translate = (outline: Point[], by: Point) =>
  outline.map(point => add(point, by));

/** Whether one is the other, moved as a whole. */
export function isMoved(from: Point[], to: Point[]): boolean {
  return (
    from.length === to.length &&
    from.every(
      (point, i) =>
        distance(subtract(to[i], point), subtract(to[0], from[0])) < 1e-6,
    )
  );
}

/** Moves a position in a place, so that it stays where it is on the floor. */
export function reanchor<T extends Point>(
  position: T,
  from: Point[] | undefined,
  to: Point[] | undefined,
): T {
  const [before, after] = [getBounds(from ?? []), getBounds(to ?? [])];
  return before && after
    ? { ...position, ...add(position, subtract(before, after)) }
    : position;
}

/** The side that a door or window is on, and how far along it that starts. */
export function locateOpening({ from, to }: Opening, outline: Point[]) {
  const sides = sidesOf(outline);
  const middle = middleOf(from, to);
  const off = sides.map(([a, b]) =>
    distance(middle, nearestOnSide(middle, a, b)),
  );
  const side = off.indexOf(Math.min(...off));
  const [start, end] = sides[side];
  const width = distance(from, to);
  const along =
    dot(subtract(middle, start), subtract(end, start)) / distance(start, end);
  return { side, start: tidy(along - width / 2), width: tidy(width) };
}

/** The ends of a door or window on a side, which it never sticks out of. */
export function openingAt(
  outline: Point[],
  side: number,
  start: number,
  width: number,
): Pick<Opening, 'from' | 'to'> {
  const [a, b] = sidesOf(outline)[side];
  const length = distance(a, b);
  const size = Math.min(width, length);
  const first = Math.min(Math.max(start, 0), length - size);
  const wall = subtract(b, a);
  const pointAt = (at: number) =>
    add(a, { x: (wall.x * at) / length, y: (wall.y * at) / length });
  return { from: pointAt(first), to: pointAt(first + size) };
}

/** Moves a door or window along its wall. */
export function slideOpening(
  opening: Opening,
  outline: Point[],
  by: Point,
  /** Such as to a grid, for how far along the wall it starts. */
  adjust: (start: number) => number,
): Opening {
  const { side, start, width } = locateOpening(opening, outline);
  const [a, b] = sidesOf(outline)[side];
  const along = dot(by, subtract(b, a)) / distance(a, b);
  return {
    ...opening,
    ...openingAt(outline, side, adjust(start + along), width),
  };
}

/** In the middle of where a side has most space between what is on it. */
export function addOpening(
  openings: Opening[],
  outline: Point[],
  side: number,
  { type, width }: { type: Opening['type']; width: number },
): Opening {
  const length = distance(...sidesOf(outline)[side]);
  const taken = openings
    .map(opening => locateOpening(opening, outline))
    .filter(other => other.side === side)
    .sort((a, b) => a.start - b.start);
  let gap = { start: 0, size: 0 };
  let from = 0;
  for (const other of [...taken, { start: length, width: 0 }]) {
    if (other.start - from > gap.size) {
      gap = { start: from, size: other.start - from };
    }
    from = Math.max(from, other.start + other.width);
  }
  const size = Math.min(width, gap.size || length);
  return {
    type,
    ...openingAt(outline, side, round(gap.start + (gap.size - size) / 2), size),
  };
}

/**
 * Keeps doors and windows on their walls. They stay where they are if there is
 * still a wall, and else go with it. Those whose wall is gone or too short for
 * them are left out. What was on no wall is left alone.
 */
export function fitOpenings(
  openings: Opening[],
  from: Point[],
  { outline, sides }: Reshape,
): Opening[] {
  const distanceTo = (point: Point, [a, b]: [Point, Point]) =>
    distance(point, nearestOnSide(point, a, b));
  const nearest = (point: Point, walls: [Point, Point][]) =>
    walls.reduce(
      (best, wall, i) =>
        distanceTo(point, wall) < distanceTo(point, walls[best]) ? i : best,
      0,
    );
  const [before, after] = [sidesOf(from), sidesOf(outline)];
  if (!before.length || !after.length) {
    return [];
  }
  return openings.flatMap(opening => {
    const middle = middleOf(opening.from, opening.to);
    const old = nearest(middle, before);
    const isOnWall = [opening.from, middle, opening.to].every(point =>
      after.some(wall => distanceTo(point, wall) < 1e-6),
    );
    if (isOnWall || distanceTo(middle, before[old]) > HAIR) {
      return [opening];
    }
    let side: number | undefined = nearest(middle, after);
    if (sides) {
      side = sides[old];
    } else if (from.length === outline.length) {
      side = old;
    }
    if (side === undefined) {
      return [];
    }
    const [start, end] = after[side];
    const wall = subtract(end, start);
    const length = lengthOf(wall);
    const width = distance(opening.from, opening.to);
    if (width > length + 1e-6) {
      return [];
    }
    const along = (point: Point) => dot(subtract(point, start), wall) / length;
    const { from: first, to: last } = openingAt(
      outline,
      side,
      along(middle) - width / 2,
      width,
    );
    return [
      along(opening.from) <= along(opening.to)
        ? { ...opening, from: first, to: last }
        : { ...opening, from: last, to: first },
    ];
  });
}

/** What a point can snap to. */
export interface SnapTargets {
  /** Of the other rooms. */
  outlines: Point[][];
  /** More corners to be level with, such as those of the same room. */
  corners?: Point[];
  grid: number;
  /** How near something has to be, in units. */
  reach: number;
}

const cornersOf = ({ outlines, corners = [] }: SnapTargets) => [
  ...outlines.flat(),
  ...corners,
];

/** The nearest of the values in reach. */
const nearestValue = (value: number, values: number[], reach: number) =>
  values.reduce<number | undefined>((best, other) => {
    const off = Math.abs(other - value);
    return off <= reach && (best === undefined || off < Math.abs(best - value))
      ? other
      : best;
  }, undefined);

export const toGrid = (value: number, grid: number) =>
  round(Math.round(value / grid) * grid);

const snapValue = (value: number, values: number[], to: SnapTargets) =>
  nearestValue(value, values, to.reach) ?? toGrid(value, to.grid);

/** To a corner, a wall, what it is almost level with, or else the grid. */
export function snapPoint(point: Point, to: SnapTargets): Point {
  const closest = (points: Point[]) =>
    points
      .filter(other => distance(point, other) <= to.reach)
      .sort((a, b) => distance(point, a) - distance(point, b))
      .at(0);
  const corner = closest(to.outlines.flat());
  if (corner) {
    return corner;
  }
  // The others are level with their corners.
  const onSlanted = closest(
    to.outlines
      .flatMap(sidesOf)
      .filter(([a, b]) => a.x !== b.x && a.y !== b.y)
      .map(([a, b]) => nearestOnSide(point, a, b)),
  );
  if (onSlanted) {
    return { x: tidy(onSlanted.x), y: tidy(onSlanted.y) };
  }
  const corners = cornersOf(to);
  return {
    x: snapValue(
      point.x,
      corners.map(({ x }) => x),
      to,
    ),
    y: snapValue(
      point.y,
      corners.map(({ y }) => y),
      to,
    ),
  };
}

/** How far to move a whole outline, so that it lines up with others. */
export function snapMove(outline: Point[], by: Point, to: SnapTargets): Point {
  const corners = cornersOf(to);
  const bounds = getBounds(outline)!;
  const snapAxis = (axis: 'x' | 'y') => {
    const values = corners.map(corner => corner[axis]);
    const offsets = outline.flatMap(corner => {
      const moved = corner[axis] + by[axis];
      const value = nearestValue(moved, values, to.reach);
      return value === undefined ? [] : [value - moved];
    });
    return offsets.length
      ? by[axis] + offsets.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a))
      : toGrid(bounds[axis] + by[axis], to.grid) - bounds[axis];
  };
  return { x: snapAxis('x'), y: snapAxis('y') };
}

/** How far to move a side, which only goes straight out or in. */
export function snapSide(
  outline: Point[],
  side: number,
  by: Point,
  /** Without it, it goes anywhere. */
  to?: SnapTargets,
): Point {
  const [a, b] = sidesOf(outline)[side];
  const wall = subtract(b, a);
  for (const axis of ['x', 'y'] as const) {
    if (wall[axis] === 0) {
      const value = a[axis] + by[axis];
      const values = to ? cornersOf(to).map(corner => corner[axis]) : [];
      const target = to ? snapValue(value, values, to) : round(value);
      return { x: 0, y: 0, [axis]: target - a[axis] };
    }
  }
  const length = lengthOf(wall);
  const normal = { x: -wall.y / length, y: wall.x / length };
  const out = to ? toGrid(dot(by, normal), to.grid) : round(dot(by, normal));
  return { x: normal.x * out, y: normal.y * out };
}

/** Whether two outlines have more in common than a wall. */
export function areOverlapping(a: Point[], b: Point[]): boolean {
  // Between these heights, no side starts, ends or crosses another.
  const heights = [
    ...[...a, ...b].map(({ y }) => y),
    ...sidesOf(a).flatMap(([from, to]) =>
      sidesOf(b).flatMap(([start, end]) => {
        const [wall, other] = [subtract(to, from), subtract(end, start)];
        const at = cross(subtract(start, from), other) / cross(wall, other);
        return at > 0 && at < 1 ? [from.y + at * wall.y] : [];
      }),
    ),
  ].sort((first, second) => first - second);
  return heights.some((top, i) => {
    const bottom = heights[i + 1];
    if (bottom === undefined || bottom - top <= HAIR) {
      return false;
    }
    const middle = (top + bottom) / 2;
    const others = stretchesAt(middle, b);
    return stretchesAt(middle, a).some(([start, end]) =>
      others.some(
        ([otherStart, otherEnd]) =>
          Math.min(end, otherEnd) - Math.max(start, otherStart) > HAIR,
      ),
    );
  });
}
