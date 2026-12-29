import { Entity } from '@backstage/catalog-model';
import {
  getLocatedIn,
  getPlaceSpec,
  isBuilding,
  isOutdoor,
  isPlace,
  isRoom,
} from './entity';

const place = (spec: object, namespace?: string): Entity => ({
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name: 'x', namespace },
  spec: { owner: 'home', ...spec } as Entity['spec'],
});
const building = (spec: object = {}) => place({ type: 'building', ...spec });
const room = (spec: object = {}) =>
  place({ type: 'room', parent: 'house', ...spec });

const yard = (spec: object = {}) =>
  place({ type: 'outdoor', parent: 'house', ...spec });

const errorsOf = (entity: Entity) => {
  const result = getPlaceSpec(entity);
  return result?.success === false ? result.errors : [];
};

describe('isPlace, isBuilding, isRoom and isOutdoor', () => {
  it('tell a yard from a room', () => {
    expect(
      [isPlace, isBuilding, isRoom, isOutdoor].map(is => is(yard())),
    ).toEqual([true, false, false, true]);
    expect(isOutdoor(room())).toBe(false);
  });

  it('tell places apart', () => {
    expect([isPlace, isBuilding, isRoom].map(is => is(building()))).toEqual([
      true,
      true,
      false,
    ]);
    expect([isPlace, isBuilding, isRoom].map(is => is(room()))).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('refuse other kinds, and the same kind from elsewhere', () => {
    expect(isPlace({ ...room(), kind: 'Resource' })).toBe(false);
    expect(isRoom({ ...room(), apiVersion: 'example.com/v1' })).toBe(false);
    expect(getPlaceSpec({ ...room(), kind: 'Resource' })).toBeUndefined();
  });
});

describe('getPlaceSpec', () => {
  it('reads a building', () => {
    const address = { street: '1 Example Street', postalCode: '00000' };
    const floors = [{ id: 'ground', title: 'Ground floor' }, { id: 'up' }];
    expect(
      getPlaceSpec(
        building({
          category: 'house',
          address,
          units: 'ft',
          floors,
          contents: [
            { ref: 'thermostat', floor: 'up', position: { x: 1, y: 2 } },
            { ref: 'component:other/alarm' },
          ],
        }),
      ),
    ).toEqual({
      success: true,
      data: {
        type: 'building',
        owner: 'group:default/home',
        category: 'house',
        address,
        units: 'ft',
        floors,
        contents: [
          {
            ref: 'resource:default/thermostat',
            floor: 'up',
            position: { x: 1, y: 2 },
          },
          { ref: 'component:other/alarm' },
        ],
      },
    });
  });

  it('needs little', () => {
    expect(getPlaceSpec(building())).toEqual({
      success: true,
      data: {
        type: 'building',
        owner: 'group:default/home',
        units: 'm',
        floors: [],
        contents: [],
      },
    });
    expect(getPlaceSpec(room())).toEqual({
      success: true,
      data: {
        type: 'room',
        owner: 'group:default/home',
        parent: 'place:default/house',
        openings: [],
        contents: [],
      },
    });
  });

  it('reads a rectangular room', () => {
    expect(
      getPlaceSpec(
        room({
          floor: 'ground',
          outline: { x: 0, y: 12, width: 11, depth: 10 },
          openings: [{ type: 'door', from: [11, 14], to: [11, 17] }],
          contents: [
            {
              ref: 'desk',
              position: { x: 2, y: 3 },
              size: { width: 5, depth: 2.5 },
              rotation: 90,
            },
          ],
        }),
      ),
    ).toMatchObject({
      success: true,
      data: {
        outline: [
          { x: 0, y: 12 },
          { x: 11, y: 12 },
          { x: 11, y: 22 },
          { x: 0, y: 22 },
        ],
        openings: [
          { type: 'door', from: { x: 11, y: 14 }, to: { x: 11, y: 17 } },
        ],
        contents: [
          {
            ref: 'resource:default/desk',
            position: { x: 2, y: 3 },
            size: { width: 5, depth: 2.5 },
            rotation: 90,
          },
        ],
      },
    });
  });

  it('reads a room given by its corners', () => {
    const points = [
      [0, 0],
      [4, 0],
      [0, 3],
    ];
    expect(
      getPlaceSpec(room({ floor: 'ground', outline: { points } })),
    ).toMatchObject({
      data: {
        outline: [
          { x: 0, y: 0 },
          { x: 4, y: 0 },
          { x: 0, y: 3 },
        ],
      },
    });
  });

  it('reads an outdoor place, also left of and above the zero point', () => {
    expect(
      getPlaceSpec(
        yard({
          category: 'yard',
          floor: 'ground',
          outline: { x: -10, y: -20.5, width: 50, depth: 20.5 },
          contents: [{ ref: 'grill', position: { x: 5, y: 3 } }],
        }),
      ),
    ).toEqual({
      success: true,
      data: {
        type: 'outdoor',
        owner: 'group:default/home',
        category: 'yard',
        parent: 'place:default/house',
        floor: 'ground',
        outline: [
          { x: -10, y: -20.5 },
          { x: 40, y: -20.5 },
          { x: 40, y: 0 },
          { x: -10, y: 0 },
        ],
        contents: [{ ref: 'resource:default/grill', position: { x: 5, y: 3 } }],
      },
    });
    expect(getPlaceSpec(yard())).toMatchObject({
      success: true,
      data: { contents: [] },
    });
  });

  it('reads heights', () => {
    const floors = [
      { id: 'basement', height: 7, elevation: -8 },
      // Overlaps, as split levels do.
      { id: 'ground', height: 9, elevation: -2 },
      { id: 'up', elevation: 0 },
    ];
    const contents = [
      { ref: 'resource:default/lamp', position: { x: 1, y: 2, z: 5.5 } },
      { ref: 'resource:default/rug', position: { x: 1, y: 2, z: 0 } },
    ];
    expect(getPlaceSpec(building({ floors }))).toMatchObject({
      data: { floors },
    });
    expect(getPlaceSpec(room({ height: 12, contents }))).toMatchObject({
      data: { height: 12, contents },
    });
    expect(getPlaceSpec(yard({ contents }))).toMatchObject({
      data: { contents },
    });
  });

  it("uses the entity's namespace for refs without one", () => {
    expect(
      getPlaceSpec(
        place(
          { type: 'room', parent: 'house', contents: [{ ref: 'desk' }] },
          'work',
        ),
      ),
    ).toMatchObject({
      data: {
        owner: 'group:work/home',
        parent: 'place:work/house',
        contents: [{ ref: 'resource:work/desk' }],
      },
    });
  });

  const outlined = (outline: unknown) => room({ floor: 'ground', outline });
  it.each([
    ['an unknown type', place({ type: 'shed' }), 'spec.type'],
    ['no spec', { ...place({}), spec: undefined }, 'spec.type'],
    ['no owner', building({ owner: undefined }), 'spec.owner'],
    ['a room with no parent', place({ type: 'room' }), 'spec.parent'],
    [
      'a parent that is not a place',
      room({ parent: 'system:default/house' }),
      'spec.parent',
    ],
    ['a building with a parent', building({ parent: 'site' }), '"parent"'],
    ['a misspelled field', room({ flor: 'ground' }), '"flor"'],
    ['unknown units', building({ units: 'yards' }), 'spec.units'],
    [
      'duplicate floors',
      building({ floors: [{ id: 'a' }, { id: 'b' }, { id: 'a' }] }),
      'spec.floors.2.id',
    ],
    [
      'a floor with no height',
      building({ floors: [{ id: 'a' }, { id: 'b', height: 0 }] }),
      'spec.floors.1.height',
    ],
    [
      'an elevation that is not a number',
      building({ floors: [{ id: 'a', elevation: '10 ft' }] }),
      'spec.floors.0.elevation',
    ],
    ['a room with a negative height', room({ height: -1 }), 'spec.height'],
    ['a building with a height', building({ height: 20 }), '"height"'],
    [
      'an item below the floor',
      room({ contents: [{ ref: 'desk', position: { x: 0, y: 0, z: -1 } }] }),
      'spec.contents.0.position.z',
    ],
    [
      'an outline with two points',
      outlined({
        points: [
          [0, 0],
          [1, 1],
        ],
      }),
      'spec.outline.points: Must have at least three points',
    ],
    [
      'an outline that is a line',
      outlined({
        points: [
          [0, 0],
          [1, 1],
          [2, 2],
        ],
      }),
      'spec.outline.points',
    ],
    [
      'a point with one number',
      outlined({ points: [[0, 0], [1], [2, 2]] }),
      'spec.outline.points.1',
    ],
    [
      'a rectangle without a depth',
      outlined({ x: 0, y: 0, width: 1 }),
      'spec.outline.depth',
    ],
    [
      'a rectangle with no width',
      outlined({ x: 0, y: 0, width: 0, depth: 1 }),
      'spec.outline.width',
    ],
    ['an outline that is not an object', outlined('big'), 'spec.outline'],
    [
      'an outline without a floor',
      room({ outline: { x: 0, y: 0, width: 1, depth: 1 } }),
      'spec.floor',
    ],
    [
      'an outdoor place with an outline and no floor',
      yard({ outline: { x: -1, y: 0, width: 1, depth: 1 } }),
      'spec.floor',
    ],
    ['an outdoor place with openings', yard({ openings: [] }), '"openings"'],
    ['an outdoor place with a height', yard({ height: 2 }), '"height"'],
    [
      'an outdoor place with no parent',
      place({ type: 'outdoor' }),
      'spec.parent',
    ],
    [
      'an item listed twice outdoors',
      yard({ contents: [{ ref: 'grill' }, { ref: 'grill' }] }),
      'spec.contents.1.ref',
    ],
    [
      'openings without an outline',
      room({ openings: [{ type: 'door', from: [0, 0], to: [1, 0] }] }),
      'spec.outline',
    ],
    [
      'an invalid ref',
      room({ contents: [{ ref: '/desk' }] }),
      'spec.contents.0.ref',
    ],
    [
      'an item listed twice',
      room({ contents: [{ ref: 'desk' }, { ref: 'resource:default/desk' }] }),
      'spec.contents.1.ref',
    ],
    [
      'an item on a floor the building does not have',
      building({ contents: [{ ref: 'desk', floor: 'attic' }] }),
      'spec.contents.0.floor',
    ],
    [
      'an item of a building with a position but no floor',
      building({ contents: [{ ref: 'desk', position: { x: 0, y: 0 } }] }),
      'spec.contents.0.floor',
    ],
  ])('names the field for %s', (_, entity, field) => {
    const errors = errorsOf(entity as Entity);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(field);
  });

  it('reports every error', () => {
    expect(errorsOf(building({ owner: undefined, units: 'yards' }))).toEqual([
      expect.stringContaining('spec.owner'),
      expect.stringContaining('spec.units'),
    ]);
  });
});

describe('getLocatedIn', () => {
  const item = (annotation?: string, namespace?: string): Entity => ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: {
      name: 'nas',
      namespace,
      annotations: annotation
        ? { 'places.beverts312.io/located-in': annotation }
        : {},
    },
  });

  it('reads the annotation of any kind', () => {
    expect(getLocatedIn(item())).toBeUndefined();
    expect(getLocatedIn(item('office'))).toBe('place:default/office');
    expect(getLocatedIn(item('office', 'work'))).toBe('place:work/office');
    expect(getLocatedIn(item('place:home/office', 'work'))).toBe(
      'place:home/office',
    );
  });

  it('throws unless it is a place', () => {
    expect(() => getLocatedIn(item('system:office'))).toThrow(
      'must be a Place',
    );
    expect(() => getLocatedIn(item('/desk'))).toThrow();
  });
});
