import { Point } from '@beverts312/backstage-plugin-places-common';
import { PixelSize } from '../FloorPlan/layout';
import { Point3D } from './model';

/** Where the camera is, by what it looks at. */
export interface Orbit {
  target: Point3D;
  distance: number;
  /** Around the target, in radians. At 0, up is up as on the plan. */
  turn: number;
  /** Above the ground, in radians. */
  tilt: number;
}

export interface Ray {
  origin: Point3D;
  direction: Point3D;
}

/** From the top to the bottom of the view, in degrees. */
export const FIELD_OF_VIEW = 35;
const TAN = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);

/** Not from below, and not from right above, where turning isn't defined. */
const MIN_TILT = 0.09;
const MAX_TILT = Math.PI / 2 - 0.01;
/** In pixels, for markers and names at the edge. */
const MARGIN = 36;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const dot = (a: Point3D, b: Point3D) => a.x * b.x + a.y * b.y + a.z * b.z;
const minus = (a: Point3D, b: Point3D): Point3D => ({
  x: a.x - b.x,
  y: a.y - b.y,
  z: a.z - b.z,
});
/** Each point, moved by as much of each direction. */
const along = (start: Point3D, ...steps: [number, Point3D][]): Point3D =>
  steps.reduce(
    (sum, [amount, direction]) => ({
      x: sum.x + amount * direction.x,
      y: sum.y + amount * direction.y,
      z: sum.z + amount * direction.z,
    }),
    start,
  );

/** The directions of the camera: right, up, and back to it from the target. */
function axesOf({ turn, tilt }: Pick<Orbit, 'turn' | 'tilt'>) {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const [high, flat] = [Math.sin(tilt), Math.cos(tilt)];
  return {
    right: { x: cos, y: -sin, z: 0 },
    up: { x: -high * sin, y: -high * cos, z: flat },
    back: { x: flat * sin, y: flat * cos, z: high },
  };
}

export const eyeOf = (orbit: Orbit): Point3D =>
  along(orbit.target, [orbit.distance, axesOf(orbit).back]);

/** Pixels per unit, at the target. */
export const scaleAt = ({ distance }: Orbit, size: PixelSize) =>
  size.height / (2 * TAN * distance);

/** Where a point is in the view. `depth` isn't positive if behind the camera. */
export function project(point: Point3D, orbit: Orbit, size: PixelSize) {
  const { right, up, back } = axesOf(orbit);
  const from = minus(point, orbit.target);
  const depth = orbit.distance - dot(from, back);
  const scale = size.height / (2 * TAN * depth);
  return {
    x: size.width / 2 + dot(from, right) * scale,
    y: size.height / 2 - dot(from, up) * scale,
    depth,
  };
}

/** The line of sight through a pixel. */
export function rayThrough(at: Point, orbit: Orbit, size: PixelSize): Ray {
  const { right, up, back } = axesOf(orbit);
  const unit = (2 * TAN) / size.height;
  return {
    origin: eyeOf(orbit),
    direction: along(
      { x: -back.x, y: -back.y, z: -back.z },
      [(at.x - size.width / 2) * unit, right],
      [(size.height / 2 - at.y) * unit, up],
    ),
  };
}

/** The camera that has all points in view from a direction. */
export function fitOrbit(
  points: Point3D[],
  direction: Pick<Orbit, 'turn' | 'tilt'>,
  size: PixelSize,
): Orbit {
  const { right, up, back } = axesOf(direction);
  const range = (axis: Point3D) => {
    const values = points.map(point => dot(point, axis));
    return [
      values.reduce((a, b) => Math.min(a, b), Infinity),
      values.reduce((a, b) => Math.max(a, b), -Infinity),
    ];
  };
  const middle = (axis: Point3D) => {
    const [low, high] = range(axis);
    return (low + high) / 2;
  };
  const start = along(
    { x: 0, y: 0, z: 0 },
    [middle(right), right],
    [middle(up), up],
    [middle(back), back],
  );
  const usable = (length: number) => Math.max(0.2, 1 - (2 * MARGIN) / length);
  const tanY = TAN * usable(size.height);
  const tanX = ((TAN * size.width) / size.height) * usable(size.width);
  const fitAt = (target: Point3D): Orbit => ({
    ...direction,
    target,
    distance: points.reduce((furthest, point) => {
      const from = minus(point, target);
      const needed =
        dot(from, back) +
        Math.max(
          Math.abs(dot(from, right)) / tanX,
          Math.abs(dot(from, up)) / tanY,
        );
      return Math.max(furthest, needed);
    }, 0.1),
  });
  // What is near looks larger, so the middle of what is seen is somewhere else.
  const recenter = (orbit: Orbit): Orbit => {
    const seen = points.map(point => project(point, orbit, size));
    const offset = (axis: 'x' | 'y', length: number) => {
      const values = seen.map(point => point[axis]);
      const low = values.reduce((least, x) => Math.min(least, x), Infinity);
      const high = values.reduce((most, x) => Math.max(most, x), -Infinity);
      return (low + high - length) / 2 / scaleAt(orbit, size);
    };
    return fitAt(
      along(
        orbit.target,
        [offset('x', size.width), right],
        [-offset('y', size.height), up],
      ),
    );
  };
  return Array.from({ length: 8 }).reduce<Orbit>(recenter, fitAt(start));
}

/** Turns around the target, in radians. */
export const turnBy = (orbit: Orbit, turn: number, tilt: number): Orbit => ({
  ...orbit,
  turn: orbit.turn + turn,
  tilt: clamp(orbit.tilt + tilt, MIN_TILT, MAX_TILT),
});

/** Moves over the ground, so that what is there follows by so many pixels. */
export function moveBy(
  orbit: Orbit,
  dx: number,
  dy: number,
  size: PixelSize,
): Orbit {
  const scale = scaleAt(orbit, size);
  const [sin, cos] = [Math.sin(orbit.turn), Math.cos(orbit.turn)];
  const sideways = -dx / scale;
  // The ground looks shorter from low down. Not without end, or it would jump.
  const forward = dy / scale / Math.max(0.3, Math.sin(orbit.tilt));
  return {
    ...orbit,
    target: along(
      orbit.target,
      [sideways, { x: cos, y: -sin, z: 0 }],
      [forward, { x: -sin, y: -cos, z: 0 }],
    ),
  };
}

/** Zooms by a factor. The ground under `anchor`, in pixels, stays there. */
export function zoomBy(
  orbit: Orbit,
  factor: number,
  size: PixelSize,
  limits: { min: number; max: number },
  anchor?: Point,
): Orbit {
  const distance = clamp(orbit.distance / factor, limits.min, limits.max);
  const kept = distance / orbit.distance;
  const { origin, direction } = rayThrough(
    anchor ?? { x: size.width / 2, y: size.height / 2 },
    orbit,
    size,
  );
  const reach = (orbit.target.z - origin.z) / direction.z;
  // Not towards the horizon, which is never reached.
  if (!anchor || !(reach > 0 && reach < 3 * orbit.distance)) {
    return { ...orbit, distance };
  }
  const ground = along(origin, [reach, direction]);
  return {
    ...orbit,
    distance,
    target: along(ground, [kept, minus(orbit.target, ground)]),
  };
}

/** Keeps the target in the box around some points, so they stay in sight. */
export function keepNear(orbit: Orbit, points: Point3D[]): Orbit {
  const within = (axis: keyof Point3D) =>
    clamp(
      orbit.target[axis],
      points.reduce((least, point) => Math.min(least, point[axis]), Infinity),
      points.reduce((most, point) => Math.max(most, point[axis]), -Infinity),
    );
  return {
    ...orbit,
    target: { x: within('x'), y: within('y'), z: within('z') },
  };
}

/** Part of the way from one to the other, from 0 to 1. */
export function between(from: Orbit, to: Orbit, progress: number): Orbit {
  const mix = (a: number, b: number) => a + (b - a) * progress;
  // The short way around.
  const around = to.turn - from.turn;
  const shortest = around - 2 * Math.PI * Math.round(around / (2 * Math.PI));
  return {
    target: {
      x: mix(from.target.x, to.target.x),
      y: mix(from.target.y, to.target.y),
      z: mix(from.target.z, to.target.z),
    },
    distance: mix(from.distance, to.distance),
    turn: from.turn + shortest * progress,
    tilt: mix(from.tilt, to.tilt),
  };
}
