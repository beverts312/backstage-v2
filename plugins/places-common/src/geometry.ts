import { Point, Size } from './types';

/** The smallest upright rectangle around something. @public */
export interface Bounds extends Point, Size {}

/** How far off a wall a point may be and still be on it. */
const TOLERANCE = 1e-9;

/**
 * The bounds of one or more shapes, such as every room on a floor. Returns
 * `undefined` if there are no points.
 *
 * @public
 */
export function getBounds(...shapes: Point[][]): Bounds | undefined {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of shapes.flat()) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return left === Infinity
    ? undefined
    : { x: left, y: top, width: right - left, depth: bottom - top };
}

/** Each side of a polygon, including the one that closes it. */
const sidesOf = (polygon: Point[]) =>
  polygon.map((from, i) => [from, polygon[(i + 1) % polygon.length]] as const);

/** The area of a polygon, whichever way round its corners go. @public */
export function getArea(polygon: Point[]): number {
  // From the first corner, so that rooms far from the origin stay exact.
  const [origin] = polygon;
  const doubled = sidesOf(polygon).reduce(
    (sum, [a, b]) =>
      sum +
      (a.x - origin.x) * (b.y - origin.y) -
      (b.x - origin.x) * (a.y - origin.y),
    0,
  );
  return Math.abs(doubled) / 2;
}

function isOnLine(point: Point, from: Point, to: Point): boolean {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const lengthSquared = dx * dx + dy * dy;
  const along = lengthSquared
    ? ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared
    : 0;
  const nearest = Math.min(1, Math.max(0, along));
  return (
    Math.hypot(
      point.x - from.x - nearest * dx,
      point.y - from.y - nearest * dy,
    ) <= TOLERANCE
  );
}

/**
 * Whether a point is in a polygon. Points on its sides are.
 *
 * @public
 */
export function isPointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (const [a, b] of sidesOf(polygon)) {
    if (isOnLine(point, a, b)) {
      return true;
    }
    // Count the sides that a line going right from the point crosses.
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Turns a position in a room into one on its floor. Positions in a room are
 * from the top left corner of its bounds, which for a room that is not a
 * rectangle may be outside the room.
 *
 * @public
 */
export function roomToFloor(position: Point, outline: Point[]): Point {
  const { x, y } = getBounds(outline) ?? { x: 0, y: 0 };
  return { x: x + position.x, y: y + position.y };
}
