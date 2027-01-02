import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import {
  ItemLayout,
  Opening,
  PlaceLayout,
  Point,
} from '@beverts312/backstage-plugin-places-common';

type Pair = [x: number, y: number];

const corners = (...pairs: Pair[]): Point[] =>
  pairs.map(([x, y]) => ({ x, y }));
const rectangle = (x: number, y: number, width: number, depth: number) =>
  corners([x, y], [x + width, y], [x + width, y + depth], [x, y + depth]);
const opening =
  (type: Opening['type']) =>
  (...ends: [from: Pair, to: Pair]): Opening => {
    const [from, to] = corners(...ends);
    return { type, from, to };
  };
const door = opening('door');
const window = opening('window');
const item = (
  name: string,
  [x, y, z]: [x: number, y: number, z?: number],
  more: Partial<ItemLayout> = {},
): ItemLayout => ({
  ref: stringifyEntityRef(parseEntityRef(name, { defaultKind: 'resource' })),
  position: { x, y, ...(z !== undefined && { z }) },
  ...more,
});

/**
 * Where the rooms and yards of examples/places.yaml are, how big they are, and
 * where things are in them, by the name of the place. The house has two floors of
 * 30 by 24 feet.
 */
export const EXAMPLE_LAYOUTS: Record<string, PlaceLayout> = {
  'example-house': {
    units: 'ft',
    floors: [
      { id: 'ground', height: 9 },
      // A foot above the ceiling below it.
      { id: 'upstairs', height: 8, elevation: 10 },
    ],
    items: [item('water-meter', [29, 25], { floor: 'ground' })],
  },
  'example-house-living-room': {
    outline: rectangle(0, 0, 18, 14),
    openings: [
      window([3, 0], [9, 0]),
      window([0, 4], [0, 9]),
      door([12, 14], [15, 14]),
    ],
    items: [
      item('sofa', [9, 10], { size: { width: 7, depth: 3 } }),
      item('device:govee-light-aabbccddeeff0001', [9, 1, 3]),
      item('device:nest-thermostat-e28aca15ff7e', [17.5, 5, 5]),
      item('device:living-room-sensor', [2, 12]),
      item('device:living-room-climate-sensor', [15.5, 2, 5]),
      item('device:example-kasa-dimmer', [11, 13.5, 4]),
    ],
  },
  // Not a rectangle.
  'example-house-kitchen': {
    outline: corners([18, 0], [30, 0], [30, 24], [17, 24], [17, 14], [18, 14]),
    openings: [
      window([21, 0], [27, 0]),
      door([17, 18], [17, 21]),
      door([30, 16], [30, 19]),
    ],
    items: [
      item('fridge', [11, 2], { size: { width: 3, depth: 3 } }),
      item('device:hue-light-000000000004', [12, 8, 4]),
      item('device:kitchen-motion-sensor', [11, 22, 7.5]),
      item('device:protect-sensor-0000000000000000000000b2', [12.5, 15.5, 7]),
      item('device:protect-sensor-0000000000000000000000b3', [6, 1]),
    ],
  },
  'example-house-hall': {
    outline: rectangle(11, 14, 6, 10),
    openings: [door([12.5, 24], [15.5, 24])],
    items: [
      item('device:front-door-sensor', [4.5, 9.5, 7]),
      item('device:ring-doorbell-b980a7b36897', [2, 9.5, 4]),
      item('device:water-leak-sensor', [0.5, 0.5]),
    ],
  },
  'example-house-office': {
    outline: rectangle(0, 14, 11, 10),
    openings: [door([11, 17], [11, 20]), window([3, 24], [8, 24])],
    items: [
      item('desk', [1.5, 5], { size: { width: 5, depth: 2.5 }, rotation: 90 }),
      item('device:hue-light-000000000002', [1.5, 3.5, 2.5]),
      item('device:hue-light-000000000003', [5.5, 5, 9]),
      item('device:hue-accessory-000000000006', [10.5, 2, 4]),
      item('nas', [9.5, 9]),
      item('device:example-kasa-strip', [5, 1]),
      item('device:office-sensor', [1.5, 9]),
    ],
  },
  'example-house-bedroom': {
    outline: rectangle(0, 0, 18, 14),
    openings: [window([6, 0], [12, 0]), door([13, 14], [16, 14])],
    items: [
      item('bed', [9, 4], { size: { width: 6, depth: 7 } }),
      item('device:nest-thermostat-b543f3bea8c8', [17.5, 11, 5]),
      item('device:bedroom-sensor', [2, 12]),
    ],
  },
  'example-house-bathroom': {
    outline: rectangle(18, 0, 12, 14),
    openings: [window([30, 5], [30, 8]), door([18, 9], [18, 11.5])],
    items: [
      item('device:protect-sensor-0000000000000000000000b1', [11.5, 8.5, 6]),
    ],
  },
  'example-house-landing': {
    outline: rectangle(0, 14, 30, 10),
    // Open to the roof, so higher than its floor.
    height: 12,
  },
  // Measured from the same point as the rooms, so what is left of the house or
  // above it on the plan is negative.
  'example-house-back-yard': {
    outline: rectangle(-10, 24, 50, 30),
    items: [
      item('device:back-yard-sensor', [8, 12, 4]),
      item('device:ring-camera-96a41dd59c86', [30, 2, 8]),
      item('device:protect-camera-0000000000000000000000c1', [12, 1, 8]),
      item('device:protect-floodlight-0000000000000000000000d1', [20, 1, 9]),
      item('grill', [34, 6], { size: { width: 5, depth: 2 } }),
    ],
  },
  'example-workshop': {
    units: 'm',
    floors: [
      { id: 'basement', height: 2.2, elevation: -2.5 },
      // Without a height, so only in 2D.
      { id: 'ground', elevation: 0 },
    ],
  },
  'example-workshop-store': {
    outline: rectangle(0, 0, 5, 6),
    openings: [door([5, 2], [5, 3])],
  },
  'example-workshop-floor': {
    outline: rectangle(0, 0, 8, 6),
    openings: [door([3, 6], [5, 6]), window([8, 2], [8, 4])],
  },
};
