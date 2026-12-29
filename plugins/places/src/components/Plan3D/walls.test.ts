import { FloorPlanRoom } from '../FloorPlan';
import { getWalls } from './walls';

const room = (
  x: number,
  y: number,
  width: number,
  depth: number,
  more: Partial<FloorPlanRoom> = {},
): FloorPlanRoom => ({
  ref: `${x} ${y}`,
  title: '',
  outline: [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + depth },
    { x, y: y + depth },
  ],
  ...more,
});
const wallsOf = (rooms: FloorPlanRoom[], elevation = 0) =>
  getWalls({ elevation, height: 3, rooms }, 'm');
const on = (x: number) => (panel: { from: any; to: any }) =>
  Math.abs(panel.from.x - x) < 1e-9 && Math.abs(panel.to.x - x) < 1e-9;
const summary = ({ from, to, bottom, top }: any) =>
  [from.y, to.y, bottom, top].map(value => Number(value.toFixed(2)));

describe('getWalls', () => {
  it('has one for each side, from the floor up', () => {
    const { walls, doors, windows } = wallsOf([room(0, 0, 4, 5)], 10);
    expect(walls).toHaveLength(4);
    expect(walls.filter(on(4)).map(summary)).toEqual([[0, 5, 10, 13]]);
    expect([...doors, ...windows]).toEqual([]);
  });

  it('has one where rooms share it, as high as the highest there', () => {
    const { walls } = wallsOf([
      room(0, 0, 4, 6),
      room(4, 2, 4, 2, { height: 5 }),
    ]);
    expect(walls.filter(on(4)).map(summary)).toEqual([
      [0, 2, 0, 3],
      [2, 4, 0, 5],
      [4, 6, 0, 3],
    ]);
  });

  it('has a door in both rooms, whichever has it', () => {
    const { walls, doors } = wallsOf([
      room(0, 0, 4, 6),
      room(4, 0, 4, 6, {
        openings: [{ type: 'door', from: { x: 4, y: 3 }, to: { x: 4, y: 2 } }],
      }),
    ]);
    expect(doors.map(summary)).toEqual([[2, 3, 0, 2.05]]);
    expect(walls.filter(on(4)).map(summary)).toEqual([
      [0, 2, 0, 3],
      [2, 3, 2.05, 3],
      [3, 6, 0, 3],
    ]);
  });

  it('has wall above and below a window, also in a low room', () => {
    const openings = [
      { type: 'window' as const, from: { x: 0, y: 1 }, to: { x: 0, y: 2 } },
    ];
    expect(
      wallsOf([room(0, 0, 4, 6, { openings })]).windows.map(summary),
    ).toEqual([[1, 2, 0.9, 2.05]]);
    const low = wallsOf([room(0, 0, 4, 6, { openings, height: 1 })]);
    expect(low.windows.map(summary)).toEqual([[1, 2, 0.4, 1]]);
  });

  it('works for slanted walls, and leaves out openings that are in none', () => {
    const triangle = {
      ref: 'a',
      title: '',
      outline: [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 0, y: 4 },
      ],
      openings: [
        { type: 'door' as const, from: { x: 3, y: 1 }, to: { x: 2, y: 2 } },
        { type: 'door' as const, from: { x: 9, y: 9 }, to: { x: 9, y: 8 } },
      ],
    };
    const { doors } = wallsOf([triangle]);
    expect(doors).toHaveLength(1);
    expect(doors[0].from.x + doors[0].from.y).toBeCloseTo(4);
    expect(
      Math.hypot(
        doors[0].from.x - doors[0].to.x,
        doors[0].from.y - doors[0].to.y,
      ),
    ).toBeCloseTo(Math.SQRT2);
  });
});
