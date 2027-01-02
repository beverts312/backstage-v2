import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { parseEntityYaml } from '@backstage/plugin-catalog-node';
import {
  BuildingSpec,
  OutdoorSpec,
  Point,
  RoomSpec,
  applyLayout,
  getArea,
  getFloorElevations,
  getFloorViews,
  getIgnoredFields,
  getPlaceSpec,
  isBuilding,
  isOutdoor,
  isPointInPolygon,
  isRoom,
  parsePlaceLayout,
  roomToFloor,
} from '@beverts312/backstage-plugin-places-common';
import { FAKE_GOVEE } from '@beverts312/backstage-plugin-govee-node/testUtils';
import { FAKE_HUE } from '@beverts312/backstage-plugin-hue-node/testUtils';
import { FAKE_NEST } from '@beverts312/backstage-plugin-nest-node/testUtils';
import { FAKE_PROTECT } from '@beverts312/backstage-plugin-protect-node/testUtils';
import { FAKE_RING } from '@beverts312/backstage-plugin-ring-node/testUtils';
import { getDeviceSpec } from '@beverts312/backstage-plugin-smart-home-common';
import { FakeSensorProvider } from '@beverts312/backstage-plugin-smart-home-node/testUtils';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'yaml';
import { EXAMPLE_LAYOUTS } from './placesData';
import { EXAMPLE_SENSORS } from './sensorsFixtures';

function readExamples(file: string): Entity[] {
  const location = {
    type: 'file',
    target: resolve(__dirname, '../../examples', file),
  };
  return [...parseEntityYaml(readFileSync(location.target), location)].map(
    result => {
      if (result.type !== 'entity') {
        throw new Error(`Not an entity: ${JSON.stringify(result)}`);
      }
      return result.entity;
    },
  );
}

const entities = readExamples('places.yaml');

function specOf(entity: Entity) {
  const result = getPlaceSpec(entity);
  if (!result?.success) {
    throw new Error(`${entity.metadata.name}: ${result?.errors.join('; ')}`);
  }
  return applyLayout(result.data, EXAMPLE_LAYOUTS[entity.metadata.name]);
}

describe('places seed data', () => {
  it('has no measurements in the YAML', () => {
    expect(entities.flatMap(getIgnoredFields)).toEqual([]);
  });

  it('has valid layouts, only of places and things that are there', () => {
    for (const [name, layout] of Object.entries(EXAMPLE_LAYOUTS)) {
      const place = entities.find(({ metadata }) => metadata.name === name)!;
      expect([name, parsePlaceLayout(place, layout)]).toEqual([
        name,
        expect.objectContaining({ success: true }),
      ]);
      const refs = specOf(place).contents.map(({ ref }) => ref);
      expect(refs).toEqual(
        expect.arrayContaining((layout.items ?? []).map(({ ref }) => ref)),
      );
    }
  });

  const building = (name: string) =>
    specOf(
      entities.find(
        entity => isBuilding(entity) && entity.metadata.name === name,
      )!,
    ) as BuildingSpec;
  const house = building('example-house');
  const rooms = entities.filter(isRoom).map(entity => ({
    name: entity.metadata.name,
    ...(specOf(entity) as RoomSpec),
  }));
  const yards = entities
    .filter(isOutdoor)
    .map(entity => specOf(entity) as OutdoorSpec);
  const drawn = rooms.flatMap(room =>
    room.outline ? [{ ...room, outline: room.outline }] : [],
  );

  const drawnIn = (name: string) =>
    drawn.filter(({ parent }) => parent === `place:default/${name}`);

  it('only has rooms on floors of their building', () => {
    expect(house.floors).toHaveLength(2);
    for (const { parent, floor } of drawn) {
      const { floors } = building(parent.split('/')[1]);
      expect(floors.map(({ id }) => id)).toContain(floor);
    }
    expect(rooms.length).toBeGreaterThan(drawn.length);
  });

  it('has a building where no room is measured', () => {
    const cabin = rooms.filter(
      ({ parent }) => parent === 'place:default/example-cabin',
    );
    expect(cabin.length).toBeGreaterThan(1);
    expect(cabin.filter(({ outline }) => outline)).toEqual([]);
  });

  it('has floors for each view, and a basement', () => {
    const viewsOf = (name: string) =>
      building(name).floors.map(floor =>
        getFloorViews(
          floor,
          drawnIn(name).filter(room => room.floor === floor.id),
        ),
      );
    expect(viewsOf('example-house')).toEqual([
      ['3d', '2d'],
      ['3d', '2d'],
    ]);
    expect(viewsOf('example-workshop')).toEqual([['3d', '2d'], ['2d']]);
    expect(viewsOf('example-cabin')).toEqual([['layout'], ['layout']]);
    expect([...getFloorElevations(house.floors).values()]).toEqual([0, 10]);
    expect([
      ...getFloorElevations(building('example-workshop').floors).values(),
    ]).toEqual([-2.5, 0]);
  });

  it('has a yard with an outline and one without, each with a sensor', () => {
    expect(yards.map(({ outline }) => Boolean(outline)).sort()).toEqual([
      false,
      true,
    ]);
    for (const { contents } of yards) {
      expect(contents.some(({ ref }) => ref.endsWith('-sensor'))).toBe(true);
    }
  });

  it('only has kinds that the catalog takes from this file', () => {
    const { catalog } = parse(
      readFileSync(resolve(__dirname, '../../app-config.yaml'), 'utf8'),
    );
    const { rules } = catalog.locations.find(({ target }: any) =>
      target.includes('/places/'),
    );
    expect(rules[0].allow).toEqual(
      expect.arrayContaining([...new Set(entities.map(({ kind }) => kind))]),
    );
  });

  it('has every fake sensor in a place, with what it measures', async () => {
    const known = await new FakeSensorProvider({
      sensors: EXAMPLE_SENSORS,
    }).listDevices();
    const sensors = entities.filter(({ spec }) => spec?.provider === 'fake');
    expect(
      Object.fromEntries(
        sensors.map(entity => {
          const result = getDeviceSpec(entity);
          if (!result?.success) {
            throw new Error(`Not a device: ${stringifyEntityRef(entity)}`);
          }
          return [result.data.deviceId, result.data.measures];
        }),
      ),
    ).toEqual(
      Object.fromEntries(
        known.map(({ deviceId, capabilities }) => [
          deviceId,
          capabilities.sensor!.measures,
        ]),
      ),
    );
    const refs = new Set(sensors.map(entity => stringifyEntityRef(entity)));
    const counts = [...rooms, ...yards].map(
      ({ contents }) => contents.filter(({ ref }) => refs.has(ref)).length,
    );
    expect(counts.reduce((a, b) => a + b)).toBe(sensors.length);
    // For views of rooms with several, and with none.
    expect(counts).toContain(2);
    expect(counts).toContain(0);
  });

  it('has rooms that fill each floor', () => {
    for (const { id } of house.floors) {
      const areas = drawnIn('example-house')
        .filter(({ floor }) => floor === id)
        .map(({ outline }) => getArea(outline));
      expect(areas.reduce((a, b) => a + b)).toBe(30 * 24);
    }
  });

  it('has openings in walls, and items in their rooms', () => {
    const isOnWall = (outline: Point[], ...points: Point[]) =>
      outline.some((a, i) => {
        const b = outline[(i + 1) % outline.length];
        // A line has no inside, so this is whether they are on it.
        return points.every(point => isPointInPolygon(point, [a, b]));
      });
    for (const { name, outline, openings, contents } of drawn) {
      for (const { from, to } of openings) {
        expect([name, from, isOnWall(outline, from, to)]).toEqual([
          name,
          from,
          true,
        ]);
      }
      for (const { ref, position } of contents) {
        expect([
          ref,
          position && isPointInPolygon(roomToFloor(position, outline), outline),
        ]).toEqual([ref, true]);
      }
    }
  });

  it('only refers to resources here or of the fake accounts', () => {
    const known = new Set([
      ...[...entities, ...readExamples('kasa.yaml')].map(entity =>
        stringifyEntityRef(entity),
      ),
      ...[
        FAKE_HUE.colorLight,
        FAKE_HUE.whiteLight,
        FAKE_HUE.plug,
        FAKE_HUE.unreachableLight,
      ].map(id => `device:default/hue-light-${id.split('-').pop()}`),
      `device:default/hue-accessory-${FAKE_HUE.dimmerSwitch.split('-').pop()}`,
      `device:default/govee-light-${FAKE_GOVEE.colorLight
        .replaceAll(':', '')
        .toLocaleLowerCase('en-US')}`,
      ...[
        ['nest-thermostat', FAKE_NEST.heatCool],
        ['nest-thermostat', FAKE_NEST.heatOnly],
        ['ring-doorbell', FAKE_RING.doorbell],
        ['ring-camera', FAKE_RING.batteryCamera],
      ].map(
        ([type, id]) =>
          `device:default/${type}-${createHash('sha256')
            .update(id)
            .digest('hex')
            .slice(0, 12)}`,
      ),
    ]);
    const protect = [
      ['sensor', FAKE_PROTECT.sensor],
      ['sensor', FAKE_PROTECT.doorSensor],
      ['sensor', FAKE_PROTECT.leakSensor],
      ['sensor', FAKE_PROTECT.offlineSensor],
      ['camera', FAKE_PROTECT.camera],
      ['camera', FAKE_PROTECT.offlineCamera],
      ['floodlight', FAKE_PROTECT.floodlight],
    ].map(([type, id]) => `device:default/protect-${type}-${id}`);
    protect.forEach(ref => known.add(ref));
    const refs = [house, ...rooms, ...yards].flatMap(({ contents }) =>
      contents.map(({ ref }) => ref),
    );
    expect(refs.filter(ref => !known.has(ref))).toEqual([]);
    expect(refs).toEqual(expect.arrayContaining(protect));
    expect(refs.some(ref => ref.includes('hue-light'))).toBe(true);
    expect(refs.some(ref => ref.includes('govee-light'))).toBe(true);
    expect(refs.filter(ref => ref.includes('nest-thermostat'))).toHaveLength(2);
    expect(
      refs.filter(ref => ref.includes('device:default/ring-')),
    ).toHaveLength(2);
  });
});
