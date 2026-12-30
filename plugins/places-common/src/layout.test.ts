import { Entity } from '@backstage/catalog-model';
import { getPlaceSpec } from './entity';
import { applyLayout, getSpecLayout, parsePlaceLayout } from './layout';
import { BuildingSpec, PlaceSpec, RoomSpec } from './types';

const place = (spec: object): Entity => ({
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name: 'here' },
  spec: { owner: 'home', ...spec } as Entity['spec'],
});
function specOf<T extends PlaceSpec>(spec: object) {
  const parsed = getPlaceSpec(place(spec));
  if (!parsed?.success) {
    throw new Error(parsed?.errors.join());
  }
  return parsed.data as T;
}

const HOUSE = {
  type: 'building',
  units: 'ft',
  floors: [{ id: 'up', title: 'Up', height: 8, elevation: 1 }, { id: 'attic' }],
  contents: [
    { ref: 'meter', floor: 'up', position: { x: 1, y: 2 } },
    { ref: 'solar' },
  ],
};
const OFFICE = {
  type: 'room',
  parent: 'house',
  floor: 'up',
  height: 9,
  outline: { x: 1, y: 1, width: 4, depth: 5 },
  openings: [{ type: 'door', from: [1, 2], to: [1, 3] }],
  contents: [
    {
      ref: 'desk',
      position: { x: 1, y: 2, z: 3 },
      size: { width: 1, depth: 2 },
      rotation: 45,
    },
    { ref: 'lamp' },
  ],
};
const YARD = {
  type: 'outdoor',
  parent: 'house',
  floor: 'up',
  outline: {
    points: [
      [0, 0],
      [5, 0],
      [0, 5],
    ],
  },
  contents: [{ ref: 'grill', position: { x: 1, y: 1 } }],
};
const SQUARE = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 2 },
  { x: 0, y: 2 },
];

describe('getSpecLayout', () => {
  it.each([
    ['building', HOUSE],
    ['room', OFFICE],
    ['outdoor place', YARD],
  ])('has all measurements of a %s', (_, written) => {
    const spec = specOf(written);
    const layout = getSpecLayout(spec);
    expect(parsePlaceLayout(place(written), layout)).toEqual({
      success: true,
      data: layout,
    });
    // Without any of its own.
    const { units, outline, openings, height, ...rest } = written as any;
    const bare = specOf({
      ...rest,
      ...(rest.floors && {
        floors: rest.floors.map(({ id, title }: any) => ({ id, title })),
      }),
      contents: rest.contents.map(({ ref }: any) => ({ ref })),
    });
    expect(getSpecLayout(bare)).toBeUndefined();
    expect(applyLayout(bare, layout)).toEqual(spec);
  });
});

describe('applyLayout', () => {
  it('leaves a place without a layout as it is', () => {
    const spec = specOf(OFFICE);
    expect(applyLayout(spec, undefined)).toBe(spec);
  });

  it('never mixes a layout with measurements in the spec', () => {
    expect(applyLayout(specOf<RoomSpec>(OFFICE), { items: [] })).toEqual({
      type: 'room',
      owner: 'group:default/home',
      parent: 'place:default/house',
      floor: 'up',
      openings: [],
      contents: [
        { ref: 'resource:default/desk' },
        { ref: 'resource:default/lamp' },
      ],
    });
    const house = applyLayout(specOf<BuildingSpec>(HOUSE), {});
    expect(house.units).toBe('m');
    expect(house.floors).toEqual([{ id: 'up', title: 'Up' }, { id: 'attic' }]);
    expect(house.contents[0]).toEqual({
      ref: 'resource:default/meter',
      floor: 'up',
    });
  });

  it('only has what is there', () => {
    const position = { x: 1, y: 1 };
    const items = ['printer', 'gone'].map(name => ({
      ref: `resource:default/${name}`,
      position,
    }));
    const { contents } = applyLayout(specOf<RoomSpec>(OFFICE), { items }, [
      'resource:default/printer',
      'resource:default/unmeasured',
      'resource:default/lamp',
    ]);
    expect(contents).toEqual([
      { ref: 'resource:default/desk' },
      { ref: 'resource:default/lamp' },
      { ref: 'resource:default/printer', position },
    ]);
  });

  it('leaves out floors that the building no longer has', () => {
    const { floors, contents } = applyLayout(specOf<BuildingSpec>(HOUSE), {
      floors: [
        { id: 'cellar', height: 7 },
        { id: 'attic', height: 6 },
      ],
      items: [
        { ref: 'resource:default/solar', floor: 'cellar', position: SQUARE[0] },
      ],
    });
    expect(floors).toEqual([
      { id: 'up', title: 'Up' },
      { id: 'attic', height: 6 },
    ]);
    expect(contents[1]).toEqual({ ref: 'resource:default/solar' });
  });
});

describe('parsePlaceLayout', () => {
  const door = { type: 'door', from: SQUARE[0], to: SQUARE[1] };
  it.each([
    [
      OFFICE,
      { outline: SQUARE.slice(2) },
      'layout.outline: Must have at least',
    ],
    [
      OFFICE,
      { outline: [0, 1, 2].map(x => ({ x, y: x })) },
      'layout.outline: Must not all',
    ],
    [OFFICE, { openings: [door] }, 'layout.outline: Required'],
    [
      OFFICE,
      { outline: SQUARE, openings: [{ ...door, to: door.from }] },
      'layout.openings.0.to: Must not be',
    ],
    [OFFICE, { height: 0 }, 'layout.height: '],
    [OFFICE, { units: 'ft' }, 'layout: Unrecognized key'],
    [
      OFFICE,
      { items: [{ ref: 'a' }, { ref: 'Resource:default/a' }] },
      'layout.items.1.ref: Duplicate',
    ],
    [
      OFFICE,
      { items: [{ ref: 'a', position: { x: 1, y: 1, z: -1 } }] },
      'layout.items.0.position.z: ',
    ],
    [YARD, { openings: [] }, 'layout: Unrecognized key'],
    [HOUSE, { units: 'yd' }, 'layout.units: '],
    [HOUSE, { outline: SQUARE }, 'layout: Unrecognized key'],
    [
      HOUSE,
      { floors: [{ id: 'x' }] },
      "layout.floors.0.id: Not one of the building's",
    ],
    [
      HOUSE,
      { floors: [{ id: 'up' }, { id: 'up' }] },
      'layout.floors.1.id: Duplicate',
    ],
    [
      HOUSE,
      { items: [{ ref: 'a', position: SQUARE[0] }] },
      'layout.items.0.floor: Required',
    ],
    [
      HOUSE,
      { items: [{ ref: 'a', floor: 'x' }] },
      'layout.items.0.floor: Not one',
    ],
    [{ type: 'room' }, {}, 'spec.parent: '],
  ])('refuses for %j: %j', (spec, layout, message) => {
    const result = parsePlaceLayout(place(spec), layout);
    expect(result).toEqual({
      success: false,
      errors: [expect.stringContaining(message)],
    });
  });
});
