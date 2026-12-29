import {
  Orbit,
  between,
  fitOrbit,
  keepNear,
  moveBy,
  project,
  rayThrough,
  turnBy,
  zoomBy,
} from './camera';

const size = { width: 800, height: 500 };
const box = [0, 30].flatMap(x =>
  [0, 24].flatMap(y => [0, 9].map(z => ({ x, y, z }))),
);
const orbit = fitOrbit(box, { turn: 0.5, tilt: 0.8 }, size);
const limits = { min: 1, max: 1000 };

describe('camera', () => {
  it.each([
    [0, 0.8],
    [2, 0.1],
    [0.8, 0.1],
    [-1, 1.5],
  ])('has everything in view, in the middle, from %s, %s', (turn, tilt) => {
    const seen = box.map(point =>
      project(point, fitOrbit(box, { turn, tilt }, size), size),
    );
    const [xs, ys] = [seen.map(({ x }) => x), seen.map(({ y }) => y)];
    for (const [values, length] of [
      [xs, size.width],
      [ys, size.height],
    ] as const) {
      const [low, high] = [Math.min(...values), Math.max(...values)];
      expect(low).toBeGreaterThan(30);
      expect(high).toBeLessThan(length - 30);
      expect(Math.abs(low + high - length)).toBeLessThan(length * 0.05);
    }
  });

  it('is the same way round as the plan from the front', () => {
    const front = fitOrbit(box, { turn: 0, tilt: 1.5 }, size);
    const [left, right, below] = [
      { x: 0, y: 0, z: 0 },
      { x: 30, y: 0, z: 0 },
      { x: 0, y: 24, z: 0 },
    ].map(point => project(point, front, size));
    expect(left.x).toBeLessThan(right.x);
    expect(left.y).toBeLessThan(below.y);
  });

  it('looks through the pixel that a point is at', () => {
    const point = { x: 3, y: 20, z: 4 };
    const { origin, direction } = rayThrough(
      project(point, orbit, size),
      orbit,
      size,
    );
    const reach = (point.z - origin.z) / direction.z;
    expect(origin.x + reach * direction.x).toBeCloseTo(point.x);
    expect(origin.y + reach * direction.y).toBeCloseTo(point.y);
  });

  it('never goes below the ground', () => {
    expect(turnBy(orbit, 0, -9).tilt).toBeGreaterThan(0);
    expect(turnBy(orbit, 0, 9).tilt).toBeLessThan(Math.PI / 2);
  });

  it('moves what is there along with the pointer', () => {
    const target = project(orbit.target, orbit, size);
    const moved = project(orbit.target, moveBy(orbit, 40, 0, size), size);
    expect(moved.x - target.x).toBeCloseTo(40, 0);
    const down = project(orbit.target, moveBy(orbit, 0, 40, size), size);
    expect(down.y).toBeGreaterThan(target.y + 25);
  });

  it('zooms towards a pixel, within limits', () => {
    const at = { x: 600, y: 300 };
    const groundAt = (camera: Orbit) => {
      const { origin, direction } = rayThrough(at, camera, size);
      const reach = (orbit.target.z - origin.z) / direction.z;
      return [origin.x + reach * direction.x, origin.y + reach * direction.y];
    };
    const zoomed = zoomBy(orbit, 2, size, limits, at);
    expect(zoomed.distance).toBeCloseTo(orbit.distance / 2);
    const [x, y] = groundAt(orbit);
    expect(groundAt(zoomed)[0]).toBeCloseTo(x);
    expect(groundAt(zoomed)[1]).toBeCloseTo(y);
    expect(zoomBy(orbit, 1e9, size, limits).distance).toBe(limits.min);
    expect(zoomBy(orbit, 1e-9, size, limits).distance).toBe(limits.max);
  });

  it('stays near what there is', () => {
    const far = { ...orbit, target: { x: 99, y: -99, z: 5 } };
    expect(keepNear(far, box).target).toEqual({ x: 30, y: 0, z: 5 });
  });

  it('goes the short way around', () => {
    const [from, to] = [6, 0.1].map(turn => ({ ...orbit, turn }));
    expect(between(from, to, 0)).toEqual(from);
    expect(between(from, to, 0.5).turn).toBeGreaterThan(6);
    expect(Math.cos(between(from, to, 1).turn)).toBeCloseTo(Math.cos(0.1));
  });
});
