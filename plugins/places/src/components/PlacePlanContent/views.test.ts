import { RoomSpec } from '@beverts312/backstage-plugin-places-common';
import { BuildingContents, FloorContents } from '../../api';
import { getRoomModel, getViews } from './views';

const outline = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
];
const room = (name: string, more = {}) => ({
  ref: `place:default/${name}`,
  title: name,
  outline,
  ...more,
});
const floor = (
  id: string,
  more: Partial<FloorContents> = {},
): FloorContents => ({
  id,
  title: `Floor ${id}`,
  rooms: [room(`room ${id}`)],
  items: [],
  height: 3,
  elevation: 0,
  ...more,
});
const views = (more: Partial<BuildingContents>) =>
  getViews(
    {
      units: 'm',
      toImport: [],
      layouts: [],
      places: [],
      floors: [],
      elsewhere: { rooms: [], items: [] },
      misplaced: [],
      ...more,
    },
    'House',
  );

describe('getViews', () => {
  it('has a floor in 3D if it has a height and an outline', () => {
    const [good, noHeight, noOutline] = views({
      floors: [
        floor('a', { elevation: undefined }),
        floor('b', { height: undefined }),
        floor('c', { rooms: [room('x', { outline: undefined })] }),
      ],
    });
    expect(good.model?.floors).toMatchObject([{ elevation: 0, height: 3 }]);
    expect(noHeight.model).toBeUndefined();
    expect(noOutline.model).toBeUndefined();
  });

  it('stacks floors, and names those that it can not', () => {
    const all = views({
      floors: [
        floor('a', { elevation: -3 }),
        floor('b'),
        floor('c', { height: undefined, elevation: 3 }),
        floor('d', { elevation: undefined }),
      ],
      outdoors: {
        places: [
          room('yard', { floor: 'b' }),
          room('roof', { floor: 'c' }),
          room('path', { floor: 'b', outline: undefined }),
        ],
        building: [],
      },
    }).pop()!;
    expect(all).toMatchObject({ id: 'all', isOnly3d: true });
    expect(all.model!.floors.map(({ elevation }) => elevation)).toEqual([
      -3, 0,
    ]);
    expect(all.model!.outdoors!.map(({ place }) => place.title)).toEqual([
      'yard',
    ]);
    expect(all.leftOut).toEqual(['Floor c', 'Floor d', 'roof']);
    // They are still in the list.
    expect(all.rooms).toHaveLength(7);
  });

  it('has no stack of one floor', () => {
    expect(
      views({ floors: [floor('a'), floor('b', { height: undefined })] }).map(
        ({ id }) => id,
      ),
    ).toEqual(['a', 'b']);
  });

  it('has outdoors around the floor it is level with', () => {
    const outdoorsWith = (floors: FloorContents[]) =>
      views({
        floors,
        outdoors: { places: [room('yard', { floor: 'a' })], building: [] },
      }).find(({ id }) => id === 'outdoors')!;
    expect(
      outdoorsWith([floor('a', { elevation: undefined }), floor('b')]).model,
    ).toMatchObject({
      floors: [{ elevation: 0, building: 'House' }],
      outdoors: [{ elevation: 0, place: { title: 'yard' } }],
    });
    const flat = outdoorsWith([floor('a', { height: undefined }), floor('b')]);
    expect(flat.model).toBeUndefined();
  });

  it("doesn't take the ID of a floor", () => {
    expect(
      views({
        floors: [floor('all'), floor('outdoors')],
        outdoors: { places: [], building: [] },
      }).map(({ id }) => id),
    ).toEqual(['all', 'outdoors', 'outdoors-', 'all-']);
  });
});

describe('getRoomModel', () => {
  const spec: RoomSpec = {
    type: 'room',
    owner: '',
    parent: '',
    floor: 'a',
    openings: [],
    contents: [],
  };
  const building = {
    type: 'building' as const,
    owner: '',
    units: 'ft' as const,
    floors: [{ id: 'a', height: 9 }],
    contents: [],
  };

  it('has the height of the room, or else of its floor', () => {
    const heightOf = (more: Partial<RoomSpec>) =>
      getRoomModel(room('x'), { ...spec, ...more }, building)?.floors[0].height;
    expect(heightOf({})).toBe(9);
    expect(heightOf({ height: 12 })).toBe(12);
    expect(heightOf({ floor: 'b' })).toBeUndefined();
    expect(getRoomModel(room('x'), spec, undefined)).toBeUndefined();
  });
});
