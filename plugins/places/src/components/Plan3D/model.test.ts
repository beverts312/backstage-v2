import { isPointInPolygon } from '@beverts312/backstage-plugin-places-common';
import { FloorPlanRoom } from '../FloorPlan';
import { fitOrbit, project } from './camera';
import {
  Model3D,
  getCorners,
  getLabels,
  getPlaced,
  getSurfaces,
  middleOf,
} from './model';
import { markerAt, pick } from './pick';

const square = (x: number, y: number, side: number) => [
  { x, y },
  { x: x + side, y },
  { x: x + side, y: y + side },
  { x, y: y + side },
];
const room = (name: string, more: Partial<FloorPlanRoom>): FloorPlanRoom => ({
  ref: name,
  title: name,
  outline: square(0, 0, 10),
  ...more,
});
const item = (
  name: string,
  position?: { x: number; y: number; z?: number },
) => ({
  ref: `resource:default/${name}`,
  title: name,
  position,
});

const model: Model3D = {
  units: 'm',
  floors: [
    {
      elevation: 0,
      height: 3,
      rooms: [
        room('hall', { items: [item('lamp', { x: 9, y: 9, z: 1 })] }),
        room('store', { outline: undefined, items: [item('box')] }),
      ],
      items: [
        { ...item('desk', { x: 2, y: 2 }), size: { width: 1, depth: 1 } },
      ],
    },
    {
      elevation: 3,
      height: 3,
      rooms: [room('bedroom', { height: 5, outline: square(0, 0, 6) })],
    },
  ],
  outdoors: [
    {
      elevation: 0,
      place: room('yard', { outline: square(-10, -10, 40), isOutdoor: true }),
    },
    {
      elevation: 0,
      place: room('patio', { outline: square(12, 0, 5), isOutdoor: true }),
    },
  ],
};

describe('model', () => {
  it('has a patio above the yard it is in, and both below the house', () => {
    const z = Object.fromEntries(
      getSurfaces(model).map(surface => [surface.room!.ref, surface.z]),
    );
    expect(z.hall).toBe(0);
    expect(z.bedroom).toBe(3);
    expect(z.patio).toBeLessThan(0);
    expect(z.yard).toBeLessThan(z.patio);
  });

  it('has items by how high they are, on their box', () => {
    expect(
      getPlaced(model).map(({ item: { title }, position }) => [
        title,
        position,
      ]),
    ).toEqual([
      ['lamp', { x: 9, y: 9, z: 1 }],
      ['desk', { x: 2, y: 2, z: 0.4 }],
    ]);
  });

  it('counts a room that is higher than its floor', () => {
    expect(Math.max(...getCorners(model).map(({ z }) => z))).toBe(8);
  });

  it('names the building where its rooms only show where it is', () => {
    const around: Model3D = {
      ...model,
      floors: [{ ...model.floors[0], building: 'House' }],
    };
    expect(getLabels(around).map(({ text }) => text)).toEqual([
      'patio',
      'yard',
      'House',
    ]);
    expect(getPlaced(around)).toEqual([]);
  });

  it('finds a point in any shape', () => {
    const horseshoe = [
      [0, 0],
      [9, 0],
      [9, 9],
      [6, 9],
      [6, 3],
      [3, 3],
      [3, 9],
      [0, 9],
    ].map(([x, y]) => ({ x, y }));
    expect(isPointInPolygon(middleOf(horseshoe), horseshoe)).toBe(true);
    expect(middleOf(square(0, 0, 10))).toEqual({ x: 5, y: 5 });
  });

  it('names a yard beside the house in the middle of it', () => {
    const { position } = getLabels(model).find(
      ({ room: ref }) => ref === 'yard',
    )!;
    expect(isPointInPolygon(position, square(-10, -10, 40))).toBe(true);
    expect(isPointInPolygon(position, square(0, 0, 10))).toBe(false);
    expect(isPointInPolygon(position, square(12, 0, 5))).toBe(false);
  });
});

describe('pick', () => {
  const size = { width: 800, height: 500 };
  const orbit = fitOrbit(getCorners(model), { turn: 0, tilt: 1 }, size);
  const scene = {
    surfaces: getSurfaces(model),
    placed: getPlaced(model),
    diameter: 20,
  };
  const at = (x: number, y: number, z: number) =>
    pick(project({ x, y, z }, orbit, size), orbit, size, scene);

  it('finds the room that is seen there', () => {
    expect(at(3, 3, 3)).toEqual({ type: 'room', ref: 'bedroom' });
    expect(at(8, 6, 0)).toEqual({ type: 'room', ref: 'hall' });
    expect(at(14, 2, 0)).toEqual({ type: 'room', ref: 'patio' });
    expect(at(25, 20, 0)).toEqual({ type: 'room', ref: 'yard' });
    expect(pick({ x: 1, y: 1 }, orbit, size, scene)).toBeUndefined();
  });

  it('finds items, unless a floor is in front of them', () => {
    const [lamp, desk] = scene.placed.map(({ position }) =>
      pick(markerAt(position, orbit, size, 20), orbit, size, scene),
    );
    expect(lamp).toMatchObject({
      type: 'item',
      placed: { item: { title: 'lamp' } },
    });
    expect(desk).toEqual({ type: 'room', ref: 'bedroom' });
  });

  it('finds no room where it only shows the building', () => {
    const surfaces = scene.surfaces.map(surface => ({
      ...surface,
      room: surface.isOutdoor ? surface.room : undefined,
    }));
    expect(
      pick(project({ x: 8, y: 6, z: 0 }, orbit, size), orbit, size, {
        ...scene,
        placed: [],
        surfaces,
      }),
    ).toBeUndefined();
  });
});
