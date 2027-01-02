import { Entity } from '@backstage/catalog-model';
import {
  getIgnoredFields,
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
          floors,
          contents: [{ ref: 'thermostat' }, { ref: 'component:other/alarm' }],
        }),
      ),
    ).toEqual({
      success: true,
      data: {
        type: 'building',
        owner: 'group:default/home',
        category: 'house',
        address,
        units: 'm',
        floors,
        contents: [
          { ref: 'resource:default/thermostat' },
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

  it('reads an outdoor place', () => {
    expect(
      getPlaceSpec(
        yard({ category: 'yard', floor: 'up', contents: [{ ref: 'grill' }] }),
      ),
    ).toEqual({
      success: true,
      data: {
        type: 'outdoor',
        owner: 'group:default/home',
        category: 'yard',
        parent: 'place:default/house',
        floor: 'up',
        contents: [{ ref: 'resource:default/grill' }],
      },
    });
  });

  it('ignores measurements, even wrong ones, and names them', () => {
    const item = {
      ref: 'desk',
      position: { x: 1, y: 2 },
      size: { width: 1 },
      rotation: 'left',
    };
    const inItem = ['position', 'size', 'rotation'].map(
      field => `spec.contents[].${field}`,
    );
    const bare = { contents: [{ ref: 'desk' }] };
    const outline = { x: 0, y: 0, width: 0 };
    const floors = [{ id: 'up', height: 0, elevation: -8 }, { id: 'attic' }];

    const house = building({
      units: 'yards',
      floors,
      contents: [{ ...item, floor: 'cellar' }],
    });
    const bareHouse = building({
      floors: floors.map(({ id }) => ({ id })),
      ...bare,
    });
    expect(getPlaceSpec(house)).toEqual(getPlaceSpec(bareHouse));
    expect(getIgnoredFields(house)).toEqual([
      'spec.units',
      'spec.floors[].height',
      'spec.floors[].elevation',
      ...inItem,
      'spec.contents[].floor',
    ]);

    const office = room({
      floor: 'up',
      outline,
      openings: [{}],
      height: -1,
      contents: [item, { ...item, ref: 'lamp' }],
    });
    expect(getPlaceSpec(office)).toEqual(
      getPlaceSpec(
        room({ floor: 'up', contents: [{ ref: 'desk' }, { ref: 'lamp' }] }),
      ),
    );
    expect(getIgnoredFields(office)).toEqual([
      'spec.outline',
      'spec.openings',
      'spec.height',
      ...inItem,
    ]);

    const garden = yard({ outline, contents: [item] });
    expect(getPlaceSpec(garden)).toEqual(getPlaceSpec(yard(bare)));
    expect(getIgnoredFields(garden)).toEqual(['spec.outline', ...inItem]);
  });

  it('ignores nothing else', () => {
    for (const entity of [
      building({
        floors: [{ id: 'up', title: 'Up' }],
        contents: [{ ref: 'a' }],
      }),
      room({ floor: 'up' }),
      { ...room({ outline: {} }), kind: 'Resource' },
      place({ type: 'shed', units: 'm' }),
      place({ type: 'building', floors: 'up', contents: [null] }),
    ]) {
      expect(getIgnoredFields(entity)).toEqual([]);
    }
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
    [
      'duplicate floors',
      building({ floors: [{ id: 'a' }, { id: 'b' }, { id: 'a' }] }),
      'spec.floors.2.id',
    ],
    ['a building with a height', building({ height: 20 }), '"height"'],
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
      'a misspelled measurement',
      room({ contents: [{ ref: 'desk', postion: { x: 1, y: 1 } }] }),
      '"postion"',
    ],
    ['floors that are not a list', building({ floors: 'up' }), 'spec.floors'],
    ['contents that are not objects', room({ contents: [1] }), 'contents.0'],
  ])('names the field for %s', (_, entity, field) => {
    const errors = errorsOf(entity as Entity);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(field);
  });

  it('reports every error', () => {
    expect(errorsOf(building({ owner: undefined, category: 1 }))).toEqual([
      expect.stringContaining('spec.owner'),
      expect.stringContaining('spec.category'),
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
