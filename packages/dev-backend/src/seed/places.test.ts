import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { parseEntityYaml } from '@backstage/plugin-catalog-node';
import {
  BuildingSpec,
  OutdoorSpec,
  Point,
  RoomSpec,
  getArea,
  getPlaceSpec,
  isBuilding,
  isOutdoor,
  isPointInPolygon,
  isRoom,
  roomToFloor,
} from '@beverts312/backstage-plugin-places-common';
import { FAKE_GOVEE } from '@beverts312/backstage-plugin-govee-node/testUtils';
import { FAKE_HUE } from '@beverts312/backstage-plugin-hue-node/testUtils';
import { FAKE_NEST } from '@beverts312/backstage-plugin-nest-node/testUtils';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const location = {
  type: 'file',
  target: resolve(__dirname, '../../examples/places.yaml'),
};

const entities = [
  ...parseEntityYaml(readFileSync(location.target), location),
].map((result): Entity => {
  if (result.type !== 'entity') {
    throw new Error(`Not an entity: ${JSON.stringify(result)}`);
  }
  return result.entity;
});

function specOf(entity: Entity) {
  const result = getPlaceSpec(entity);
  if (!result?.success) {
    throw new Error(`${entity.metadata.name}: ${result?.errors.join('; ')}`);
  }
  return result.data;
}

describe('places seed data', () => {
  const house = specOf(entities.find(isBuilding)!) as BuildingSpec;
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

  it('only has rooms on floors of the house', () => {
    const floors = house.floors.map(({ id }) => id);
    expect(floors).toHaveLength(2);
    for (const room of drawn) {
      expect(floors).toContain(room.floor);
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

  it('has a yard with an outline and one without, each with a sensor', () => {
    expect(yards.map(({ outline }) => Boolean(outline)).sort()).toEqual([
      false,
      true,
    ]);
    for (const { contents } of yards) {
      expect(contents.some(({ ref }) => ref.endsWith('-sensor'))).toBe(true);
    }
  });

  it('has rooms that fill each floor', () => {
    for (const { id } of house.floors) {
      const areas = drawn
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
      ...entities.map(entity => stringifyEntityRef(entity)),
      ...[
        FAKE_HUE.colorLight,
        FAKE_HUE.whiteLight,
        FAKE_HUE.plug,
        FAKE_HUE.unreachableLight,
      ].map(id => `resource:default/hue-light-${id.split('-').pop()}`),
      `resource:default/hue-accessory-${FAKE_HUE.dimmerSwitch
        .split('-')
        .pop()}`,
      `resource:default/govee-light-${FAKE_GOVEE.colorLight
        .replaceAll(':', '')
        .toLocaleLowerCase('en-US')}`,
      ...[FAKE_NEST.heatCool, FAKE_NEST.heatOnly].map(
        id =>
          `resource:default/nest-thermostat-${createHash('sha256')
            .update(id)
            .digest('hex')
            .slice(0, 12)}`,
      ),
    ]);
    const refs = [house, ...rooms, ...yards].flatMap(({ contents }) =>
      contents.map(({ ref }) => ref),
    );
    expect(refs.filter(ref => !known.has(ref))).toEqual([]);
    expect(refs.some(ref => ref.includes('hue-light'))).toBe(true);
    expect(refs.some(ref => ref.includes('govee-light'))).toBe(true);
    expect(refs.filter(ref => ref.includes('nest-thermostat'))).toHaveLength(2);
  });
});
