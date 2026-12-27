import { getArea, getBounds, isPointInPolygon, roomToFloor } from './geometry';
import { Point } from './types';

const polygon = (...pairs: [number, number][]): Point[] =>
  pairs.map(([x, y]) => ({ x, y }));

const square = polygon([2, 3], [6, 3], [6, 7], [2, 7]);
// The top right quarter is missing.
const lShape = polygon([0, 0], [2, 0], [2, 2], [4, 2], [4, 4], [0, 4]);

describe('getBounds', () => {
  it('covers every shape', () => {
    expect(getBounds(square)).toEqual({ x: 2, y: 3, width: 4, depth: 4 });
    expect(getBounds(square, polygon([-1, 5], [0, 9]))).toEqual({
      x: -1,
      y: 3,
      width: 7,
      depth: 6,
    });
  });

  it('is undefined without points', () => {
    expect(getBounds()).toBeUndefined();
    expect(getBounds([], [])).toBeUndefined();
  });
});

describe('getArea', () => {
  it('is the same whichever way round the corners go', () => {
    expect(getArea(square)).toBe(16);
    expect(getArea([...square].reverse())).toBe(16);
    expect(getArea(lShape)).toBe(12);
  });

  it('is zero for a line or no points', () => {
    expect(getArea(polygon([0, 0], [1, 1], [2, 2]))).toBe(0);
    expect(getArea([])).toBe(0);
  });
});

describe('isPointInPolygon', () => {
  it.each([
    ['inside', 1, 3, true],
    ['in the missing corner', 3, 1, false],
    ['level with a corner, inside', 1, 2, true],
    ['level with a corner, outside', -1, 2, false],
    ['outside', 5, 3, false],
    ['on a side', 0, 1, true],
    ['on the side that closes it', 0, 3, true],
    ['on a corner', 4, 4, true],
    ['in line with a side, past its end', 2, 5, false],
  ])('%s', (_, x, y, expected) => {
    expect(isPointInPolygon({ x, y }, lShape)).toBe(expected);
  });

  it('counts a slanted side despite rounding', () => {
    const triangle = polygon([0, 0], [3, 1], [0, 1]);
    expect(isPointInPolygon({ x: 0.3, y: 0.1 }, triangle)).toBe(true);
  });
});

describe('roomToFloor', () => {
  it('starts at the top left corner of the bounds', () => {
    expect(roomToFloor({ x: 1, y: 0.5 }, square)).toEqual({ x: 3, y: 3.5 });
    const cornerless = polygon([5, 2], [8, 2], [8, 6], [4, 6]);
    expect(roomToFloor({ x: 0, y: 0 }, cornerless)).toEqual({ x: 4, y: 2 });
  });
});
