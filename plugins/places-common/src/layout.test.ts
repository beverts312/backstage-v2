import { Entity } from '@backstage/catalog-model';
import { getPlaceSpec } from './entity';
import { applyLayout, parsePlaceLayout } from './layout';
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
  floors: [{ id: 'up', title: 'Up' }, { id: 'attic' }],
  contents: [{ ref: 'meter' }, { ref: 'solar' }],
};
const OFFICE = {
  type: 'room',
  parent: 'house',
  floor: 'up',
  contents: [{ ref: 'desk' }, { ref: 'lamp' }],
};
const YARD = {
  type: 'outdoor',
  parent: 'house',
  floor: 'up',
  contents: [{ ref: 'grill' }],
};
const SQUARE = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 2 },
  { x: 0, y: 2 },
];

describe('applyLayout', () => {
  it('leaves a place without a layout as it is', () => {
    const spec = specOf(OFFICE);
    expect(applyLayout(spec, undefined)).toBe(spec);
  });

  it('adds the measurements of each type of place', () => {
    const openings = [
      { type: 'door' as const, from: SQUARE[0], to: SQUARE[1] },
    ];
    const desk = {
      ref: 'resource:default/desk',
      position: { x: 1, y: 2, z: 3 },
      size: { width: 1, depth: 2 },
      rotation: 45,
    };
    const room = { outline: SQUARE, openings, height: 9, items: [desk] };
    expect(parsePlaceLayout(place(OFFICE), room)).toEqual({
      success: true,
      data: room,
    });
    expect(applyLayout(specOf(OFFICE), room)).toEqual({
      type: 'room',
      owner: 'group:default/home',
      parent: 'place:default/house',
      floor: 'up',
      outline: SQUARE,
      openings,
      height: 9,
      contents: [desk, { ref: 'resource:default/lamp' }],
    });

    const grill = { ref: 'resource:default/grill', position: SQUARE[2] };
    expect(
      applyLayout(specOf(YARD), { outline: SQUARE, items: [grill] }),
    ).toMatchObject({ outline: SQUARE, contents: [grill] });

    const meter = {
      ref: 'resource:default/meter',
      floor: 'up',
      position: SQUARE[1],
    };
    expect(
      applyLayout(specOf(HOUSE), {
        units: 'ft',
        floors: [{ id: 'up', height: 8, elevation: 1 }],
        items: [meter],
      }),
    ).toMatchObject({
      units: 'ft',
      floors: [
        { id: 'up', title: 'Up', height: 8, elevation: 1 },
        { id: 'attic' },
      ],
      contents: [meter, { ref: 'resource:default/solar' }],
    });
  });

  it('has units and no openings for an empty layout', () => {
    expect(applyLayout(specOf<BuildingSpec>(HOUSE), {}).units).toBe('m');
    expect(applyLayout(specOf<RoomSpec>(OFFICE), {}).openings).toEqual([]);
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
