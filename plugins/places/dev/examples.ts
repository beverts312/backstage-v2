import { Point } from '@beverts312/backstage-plugin-places-common';
import { FloorPlanItem, FloorPlanProps, FloorPlanRoom } from '../src';

const corners = (...pairs: [number, number][]): Point[] =>
  pairs.map(([x, y]) => ({ x, y }));
const rectangle = (x: number, y: number, width: number, depth: number) =>
  corners([x, y], [x + width, y], [x + width, y + depth], [x, y + depth]);

const item = (
  name: string,
  title: string,
  type: string,
  more: Partial<FloorPlanItem> = {},
): FloorPlanItem => ({
  ref: `resource:default/${name}`,
  href: `/catalog/default/resource/${name}`,
  title,
  type,
  ...more,
});
const room = (
  name: string,
  title: string,
  outline: Point[],
  more: Partial<FloorPlanRoom> = {},
): FloorPlanRoom => ({
  ref: `place:default/${name}`,
  href: `/catalog/default/place/${name}`,
  title,
  outline,
  ...more,
});

export const office = room('office', 'Office', rectangle(0, 14, 11, 10), {
  openings: [
    { type: 'door', from: { x: 11, y: 17 }, to: { x: 11, y: 20 } },
    { type: 'window', from: { x: 3, y: 24 }, to: { x: 8, y: 24 } },
  ],
  items: [
    item('desk', 'Desk', 'furniture', {
      position: { x: 1.5, y: 5 },
      size: { width: 5, depth: 2.5 },
      rotation: 90,
    }),
    item('desk-lamp', 'Desk lamp', 'hue-light', {
      position: { x: 1.5, y: 3.5 },
    }),
    item('ceiling-light', 'Ceiling light', 'hue-light', {
      position: { x: 5.5, y: 5 },
    }),
    item('switch', 'Office switch', 'hue-accessory', {
      position: { x: 10.5, y: 2 },
    }),
    item('nas', 'NAS', 'server', { position: { x: 9.5, y: 9 } }),
    item('printer', 'Printer', 'printer'),
  ],
});

/** The ground floor of packages/dev-backend/examples/places.yaml. */
export const groundFloor: FloorPlanProps = {
  label: 'Ground floor',
  rooms: [
    room('living-room', 'Living room', rectangle(0, 0, 18, 14), {
      openings: [
        { type: 'window', from: { x: 3, y: 0 }, to: { x: 9, y: 0 } },
        { type: 'window', from: { x: 0, y: 4 }, to: { x: 0, y: 9 } },
        { type: 'door', from: { x: 12, y: 14 }, to: { x: 15, y: 14 } },
      ],
      items: [
        item('sofa', 'Sofa', 'furniture', {
          position: { x: 9, y: 10 },
          size: { width: 7, depth: 3 },
        }),
      ],
    }),
    room(
      'kitchen',
      'Kitchen',
      corners([18, 0], [30, 0], [30, 24], [17, 24], [17, 14], [18, 14]),
      {
        openings: [
          { type: 'window', from: { x: 21, y: 0 }, to: { x: 27, y: 0 } },
          { type: 'door', from: { x: 17, y: 18 }, to: { x: 17, y: 21 } },
          { type: 'door', from: { x: 30, y: 16 }, to: { x: 30, y: 19 } },
        ],
        items: [
          item('fridge', 'Fridge', 'appliance', {
            position: { x: 11, y: 2 },
            size: { width: 3, depth: 3 },
          }),
          item('coffee-plug', 'Coffee maker', 'hue-light', {
            position: { x: 12, y: 8 },
          }),
        ],
      },
    ),
    room('hall', 'Hall', rectangle(11, 14, 6, 10), {
      openings: [
        { type: 'door', from: { x: 12.5, y: 24 }, to: { x: 15.5, y: 24 } },
      ],
      items: [
        item('thermostat', 'Thermostat', 'thermostat', {
          position: { x: 0.5, y: 6 },
        }),
      ],
    }),
    office,
    {
      ref: 'place:default/garage',
      title: 'Garage',
      items: [item('garage-light', 'Garage light', 'hue-light')],
    },
  ],
  items: [
    item('water-meter', 'Water meter', 'meter', { position: { x: 29, y: 25 } }),
    item('solar-panels', 'Solar panels', 'solar'),
  ],
};

/** Forty things in a rack, and a room without a single right angle. */
export const crowdedRoom: FloorPlanProps = {
  label: 'Server room',
  rooms: [
    room(
      'server-room',
      'Server room with a rather long name',
      corners([4, 0], [12, 1], [10, 8], [0, 6]),
      {
        items: Array.from({ length: 40 }, (_, i) =>
          item(`server-${i + 1}`, `Server ${i + 1}`, 'server', {
            position: { x: 5 + (i % 4) * 0.2, y: 4 },
          }),
        ),
      },
    ),
  ],
};
