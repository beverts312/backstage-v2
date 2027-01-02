import { Entity } from '@backstage/catalog-model';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import {
  BuildingSpec,
  createLayoutFile,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';
import {
  house,
  layoutsIn,
  layoutsOf,
  place,
  relate,
  resource,
  split,
} from './__testUtils__/house';
import { getBuildingContents, importLayoutFile } from './api';

const load = (
  catalogApi: any,
  building: Entity,
  placesApi = layoutsOf(layoutsIn(house())),
) => {
  const parsed = getPlaceSpec(building);
  if (!parsed?.success) {
    throw new Error('Invalid building');
  }
  return getBuildingContents(
    { catalogApi, placesApi },
    building,
    parsed.data as BuildingSpec,
    ref => `/${ref}`,
  );
};

describe('getBuildingContents', () => {
  it('sorts everything by floor', async () => {
    const entities = house();
    const { floors, elsewhere, misplaced } = await load(
      catalogApiMock({ entities }),
      entities[0],
    );
    expect(floors.map(({ id, title }) => [id, title])).toEqual([
      ['ground', 'Ground floor'],
      ['up', 'up'],
    ]);
    const [office] = floors[0].rooms;
    expect(floors[0].rooms).toHaveLength(1);
    expect(office).toMatchObject({
      ref: 'place:default/office',
      title: 'Office',
      href: '/place:default/office',
    });
    expect(office.items).toEqual([
      {
        ref: 'resource:default/gone',
        title: 'gone',
        position: { x: 8, y: 8 },
        isMissing: true,
      },
      {
        ref: 'resource:default/lamp',
        title: 'Lamp',
        type: 'kasa-light',
        href: '/resource:default/lamp',
        position: { x: 1, y: 1 },
      },
      {
        ref: 'resource:default/printer',
        title: 'Printer',
        type: 'kasa-light',
        href: '/resource:default/printer',
      },
    ]);
    expect(floors[0].items.map(({ title }) => title)).toEqual(['Meter']);
    expect(floors[1].rooms.map(({ title }) => title)).toEqual(['Bedroom']);

    // Including the room on a floor there isn't, which can't be drawn.
    expect(
      elsewhere.rooms.map(({ title, outline }) => [title, outline]),
    ).toEqual([
      ['Attic', undefined],
      ['Garage', undefined],
    ]);
    expect(elsewhere.items.map(({ title }) => title)).toEqual(['Solar panels']);
    expect(misplaced).toEqual([
      { ref: 'place:default/attic', title: 'Attic', floor: 'roof' },
    ]);
  });

  it('shows what is also in a room only there, unless it has a place of its own', async () => {
    const entities = relate([
      place('house', {
        type: 'building',
        floors: [{ id: 'ground' }],
        contents: [
          { ref: 'lamp' },
          { ref: 'nas', floor: 'ground', position: { x: 1, y: 1 } },
        ],
      }),
      place('office', {
        type: 'room',
        parent: 'house',
        floor: 'ground',
        contents: [{ ref: 'lamp' }, { ref: 'nas' }],
      }),
      resource('lamp'),
      resource('nas'),
    ]);
    const { floors, elsewhere } = await load(
      catalogApiMock({ entities }),
      entities[0],
      layoutsOf(layoutsIn(entities)),
    );
    expect(floors[0].rooms[0].items).toHaveLength(2);
    expect(floors[0].items.map(({ title }) => title)).toEqual(['nas']);
    expect(elsewhere.items).toEqual([]);
  });

  it('shows what the building listed in a yard, once its line is there', async () => {
    const titles = async (own: object[], yard: object[]) => {
      const entities = relate([
        place('house', {
          type: 'building',
          floors: [{ id: 'ground' }],
          contents: own,
        }),
        place('yard', { type: 'outdoor', parent: 'house', contents: yard }),
        resource('lamp'),
      ]);
      const { elsewhere, outdoors } = await load(
        catalogApiMock({ entities }),
        entities[0],
        layoutsOf(),
      );
      return [elsewhere.items, outdoors!.places[0].items!].map(items =>
        items.map(({ title }) => title),
      );
    };
    expect(await titles([{ ref: 'lamp' }], [])).toEqual([['lamp'], []]);
    expect(await titles([], [{ ref: 'lamp' }])).toEqual([[], ['lamp']]);
  });

  it('makes three requests for 50 rooms and 500 items', async () => {
    const rooms = Array.from({ length: 50 }, (_, room) =>
      place(`room-${room}`, {
        type: 'room',
        parent: 'office',
        floor: 'ground',
        outline: { x: room * 10, y: 0, width: 10, depth: 10 },
        contents: Array.from({ length: 10 }, (__, item) => ({
          ref: `item-${room}-${item}`,
          position: { x: item, y: 5 },
        })),
      }),
    );
    const items = rooms.flatMap((_, room) =>
      Array.from({ length: 10 }, (__, item) =>
        resource(`item-${room}-${item}`),
      ),
    );
    const entities = relate([
      place('office', { type: 'building', floors: [{ id: 'ground' }] }),
      ...rooms,
      ...items,
    ]);
    const catalog = catalogApiMock({ entities });
    const catalogApi = catalogApiMock.mock({
      getEntities: request => catalog.getEntities(request),
      getEntitiesByRefs: request => catalog.getEntitiesByRefs(request),
    });

    const placesApi = layoutsOf(layoutsIn(entities));
    const { floors } = await load(catalogApi, entities[0], placesApi);
    expect(floors[0].rooms).toHaveLength(50);
    expect(floors[0].rooms.flatMap(room => room.items)).toHaveLength(500);
    expect(catalogApi.getEntities).toHaveBeenCalledTimes(1);
    expect(catalogApi.getEntitiesByRefs).toHaveBeenCalledTimes(1);
    expect(placesApi.getLayouts).toHaveBeenCalledTimes(1);
  });

  it('ignores measurements that are still in the catalog', async () => {
    const written = house();
    const { entities, layouts } = split(written);
    const [before, after] = await Promise.all(
      [written, entities].map(each =>
        load(catalogApiMock({ entities: each }), each[0], layoutsOf(layouts)),
      ),
    );
    expect(before.floors[0].rooms[0].outline).toBeDefined();
    expect(before).toEqual(after);

    const without = await load(
      catalogApiMock({ entities: written }),
      written[0],
      layoutsOf(),
    );
    expect(without.layouts).toEqual([]);
    expect(without.units).toBe('m');
    expect(without.floors[0].rooms[0].outline).toBeUndefined();
    // Nor is the floor of what was on the building's own plan.
    expect(without.elsewhere.items.map(({ title }) => title)).toEqual([
      'Meter',
      'Solar panels',
    ]);
  });

  it('has a position for what is only there by its annotation', async () => {
    const entities = house();
    const position = { x: 3, y: 4 };
    const { floors } = await load(
      catalogApiMock({ entities }),
      entities[0],
      layoutsOf([
        {
          placeRef: 'place:default/office',
          version: 1,
          layout: { items: [{ ref: 'resource:default/printer', position }] },
        },
      ]),
    );
    const { items, outline } = floors[0].rooms[0];
    expect(outline).toBeUndefined();
    expect(items!.map(item => [item.title, item.position])).toEqual([
      ['gone', undefined],
      ['Lamp', undefined],
      ['Printer', position],
    ]);
  });

  it('has what the catalog has if the layouts cannot be loaded', async () => {
    const { entities } = split(house());
    const placesApi = layoutsOf();
    placesApi.getLayouts.mockRejectedValue(new Error('No database'));
    const { floors, layoutError } = await load(
      catalogApiMock({ entities: entities }),
      entities[0],
      placesApi,
    );
    expect(layoutError?.message).toBe('No database');
    expect(floors[0].rooms[0].items).toHaveLength(3);
  });
});

it('gives the same plan from a file that is imported into an empty database', async () => {
  const { entities, layouts } = split(house());
  const building = entities[0];
  const catalogApi = catalogApiMock({ entities });
  const before = await load(catalogApi, building, layoutsOf(layouts));
  expect(before.floors[0].rooms[0].outline).toBeDefined();

  const empty = layoutsOf();
  const result = await importLayoutFile(empty, {
    text: createLayoutFile(building, before.layouts),
    buildingRef: 'place:default/house',
    placeRefs: before.places.map(({ ref }) => ref),
  });
  expect(result).toEqual({ leftOut: [] });
  const after = await load(catalogApi, building, empty);
  const sameVersions = before.layouts.map(saved => ({ ...saved, version: 0 }));
  expect(after).toEqual({ ...before, layouts: sameVersions });
});
