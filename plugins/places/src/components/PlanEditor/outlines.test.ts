import { Point } from '@beverts312/backstage-plugin-places-common';
import {
  SnapTargets,
  addCorner,
  addOpening,
  areOverlapping,
  checkOutline,
  fitOpenings,
  isMoved,
  isRectangle,
  locateOpening,
  moveCorner,
  moveSide,
  openingAt,
  rectangleOf,
  removeCorner,
  resizeRectangle,
  setLength,
  snapMove,
  snapPoint,
  snapSide,
} from './outlines';

const points = (...pairs: [number, number][]): Point[] =>
  pairs.map(([x, y]) => ({ x, y }));
const box = (x: number, y: number, width: number, depth: number) =>
  rectangleOf({ x, y }, { x: x + width, y: y + depth });

const square = box(0, 0, 10, 10);
const TOP = 0;
const RIGHT = 1;

describe('snapping', () => {
  const to: SnapTargets = {
    outlines: [box(0, 0, 10.37, 8.21)],
    grid: 0.5,
    reach: 0.4,
  };

  it('is to a corner, a wall, or else the grid', () => {
    expect(snapPoint({ x: 10.6, y: 8 }, to)).toEqual({ x: 10.37, y: 8.21 });
    expect(snapPoint({ x: 10.6, y: 4.1 }, to)).toEqual({ x: 10.37, y: 4 });
    expect(snapPoint({ x: 14.2, y: 4.1 }, to)).toEqual({ x: 14, y: 4 });
    // Level with a corner that is far away.
    expect(snapPoint({ x: 30.1, y: 8.4 }, to)).toEqual({ x: 30, y: 8.21 });
  });

  it('is to a slanted wall', () => {
    const slanted = { ...to, outlines: [points([0, 0], [10, 10], [0, 10])] };
    expect(snapPoint({ x: 5.1, y: 4.9 }, slanted)).toEqual({ x: 5, y: 5 });
  });

  it('is of a whole room, by any of its corners', () => {
    const by = snapMove(box(20, 20, 5, 5), { x: -9.5, y: -16.9 }, to);
    expect(20 + by.x).toBeCloseTo(10.37);
    // Its bottom, at 8.1.
    expect(25 + by.y).toBeCloseTo(8.21);
    expect(snapMove(square, { x: 30.2, y: 30.3 }, to)).toEqual({
      x: 30,
      y: 30.5,
    });
  });

  it('is of a wall, which only goes straight out', () => {
    const room = box(0, 8.21, 9, 5);
    expect(snapSide(room, RIGHT, { x: 1.2, y: 7 }, to).x).toBeCloseTo(1.37);
    expect(snapSide(room, RIGHT, { x: 1.2, y: 7 }, to).y).toBe(0);
    expect(snapSide(room, RIGHT, { x: 1.234, y: 7 }).x).toBeCloseTo(1.23);
    const out = snapSide(points([0, 0], [4, 4], [0, 4]), 0, { x: 1, y: -1 });
    expect(out.x).toBeCloseTo(-out.y);
  });
});

it('draws the ground floor of the example house, with walls that meet', () => {
  const rooms = [
    box(0, 0, 18, 14),
    points([18, 0], [30, 0], [30, 24], [17, 24], [17, 14], [18, 14]),
    box(11, 14, 6, 10),
    box(0, 14, 11, 10),
  ];
  // By a hand that is up to a fifth of a foot off.
  const off = [0.2, -0.15, 0.1, -0.2, 0.05];
  const drawn = rooms.reduce<Point[][]>((outlines, room, i) => {
    const corners = room.map(({ x, y }, j) =>
      snapPoint(
        { x: x + off[(i + j) % 5], y: y + off[(i + 2 * j) % 5] },
        { outlines, grid: 0.5, reach: 0.4 },
      ),
    );
    return [...outlines, corners];
  }, []);
  expect(drawn).toEqual(rooms);
  expect(drawn.map(checkOutline)).toEqual(rooms.map(() => undefined));
  expect(
    drawn.some((a, i) => drawn.slice(i + 1).some(b => areOverlapping(a, b))),
  ).toBe(false);
});

describe('reshaping', () => {
  it('moves, adds and removes corners', () => {
    expect(moveCorner(square, 2, { x: 12, y: 11 }).outline[2]).toEqual({
      x: 12,
      y: 11,
    });
    const five = addCorner(square, 3);
    expect(five.outline[4]).toEqual({ x: 0, y: 5 });
    expect(removeCorner(five.outline, 4).outline).toEqual(square);
    // Onto the next one, they become one.
    expect(moveCorner(square, 2, square[3]).outline).toHaveLength(3);
  });

  it('moves a wall with the ends of those beside it', () => {
    expect(moveSide(square, TOP, { x: 0, y: -2 }).outline).toEqual(
      box(0, -2, 10, 12),
    );
  });

  it('pulls half a wall out, with a step', () => {
    const { outline } = addCorner(square, TOP);
    expect(moveSide(outline, 1, { x: 0, y: -3 }).outline).toEqual(
      points([0, 0], [5, 0], [5, -3], [10, -3], [10, 10], [0, 10]),
    );
  });

  it('has exact sizes', () => {
    expect(setLength(square, TOP, 12.5).outline).toEqual(box(0, 0, 12.5, 10));
    expect(resizeRectangle(square, { depth: 3 }).outline).toEqual(
      box(0, 0, 10, 3),
    );
    expect(isRectangle(square)).toBe(true);
    expect(isRectangle(points([5, 0], [10, 5], [5, 10], [0, 5]))).toBe(false);
  });

  it('tells moving from reshaping', () => {
    expect(isMoved(square, box(3, 4, 10, 10))).toBe(true);
    expect(isMoved(square, box(3, 4, 10, 11))).toBe(false);
  });

  it('keeps doors on their walls', () => {
    const [from, to] = points([10, 3], [10, 6]);
    const door = { type: 'door' as const, from, to };
    const fit = (reshape: ReturnType<typeof moveSide>) =>
      fitOpenings([door], square, reshape);
    expect(fit(moveSide(square, RIGHT, { x: 2, y: 0 }))).toEqual([
      { ...door, from: { x: 12, y: 3 }, to: { x: 12, y: 6 } },
    ]);
    // Another wall, or the same one with more corners, changes nothing.
    expect(fit(moveSide(square, TOP, { x: 0, y: -2 }))).toEqual([door]);
    expect(fit(addCorner(square, RIGHT))).toEqual([door]);
    // Its wall is now shorter than where it was, and then than the door.
    expect(fit(resizeRectangle(square, { depth: 4 }))).toEqual([
      { ...door, from: { x: 10, y: 1 }, to: { x: 10, y: 4 } },
    ]);
    expect(fit(resizeRectangle(square, { depth: 2 }))).toEqual([]);
    expect(fit(removeCorner(square, RIGHT))).toEqual([]);
  });
});

describe('doors and windows', () => {
  it('go where a wall has space, and stay on it', () => {
    const door = { type: 'door' as const, width: 3 };
    const first = addOpening([], square, RIGHT, door);
    expect(first).toEqual({
      type: 'door',
      from: { x: 10, y: 3.5 },
      to: { x: 10, y: 6.5 },
    });
    const second = addOpening([first], square, RIGHT, door);
    expect(locateOpening(second, square)).toEqual({
      side: RIGHT,
      start: 0.25,
      width: 3,
    });
    expect(openingAt(square, RIGHT, 9, 3)).toEqual({
      from: { x: 10, y: 7 },
      to: { x: 10, y: 10 },
    });
    // No wider than the wall.
    expect(openingAt(square, RIGHT, -4, 30)).toEqual({
      from: { x: 10, y: 0 },
      to: { x: 10, y: 10 },
    });
  });
});

describe('checking', () => {
  it('says why an outline is not valid', () => {
    expect(checkOutline(square)).toBeUndefined();
    expect(checkOutline(addCorner(square, 0).outline)).toBeUndefined();
    expect(checkOutline(points([0, 0], [1, 1]))).toMatch(/three corners/);
    expect(checkOutline(points([0, 0], [1, 1], [2, 2]))).toMatch(/one line/);
    expect(checkOutline(points([0, 0], [10, 10], [10, 0], [0, 12]))).toMatch(
      /cross/,
    );
    // There and back again.
    expect(
      checkOutline(points([0, 0], [10, 0], [10, 10], [10, 5], [0, 5])),
    ).toMatch(/cross/);
  });

  it('finds rooms that overlap, but not those that share a wall', () => {
    const corner = points(
      [10, 0],
      [20, 0],
      [20, 20],
      [5, 20],
      [5, 10],
      [10, 10],
    );
    expect(areOverlapping(square, corner)).toBe(false);
    expect(areOverlapping(square, box(9.99, 0, 5, 5))).toBe(false);
    expect(areOverlapping(square, box(9, 0, 5, 5))).toBe(true);
    expect(areOverlapping(square, box(2, 2, 2, 2))).toBe(true);
    expect(areOverlapping(square, square)).toBe(true);
    // They cross without a corner of either in the other.
    expect(areOverlapping(square, box(4, -5, 2, 20))).toBe(true);
    const slanted = points([10, 0], [20, 0], [20, 10]);
    expect(areOverlapping(points([10, 0], [20, 10], [10, 10]), slanted)).toBe(
      false,
    );
  });
});
