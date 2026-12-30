import { Device } from '@beverts312/backstage-plugin-lights-react';
import {
  filterDevices,
  Filters,
  groupDevices,
  Grouping,
  optionsOf,
  toListing,
} from './listing';

const device = (name: string, more: Partial<Device> = {}): Device => ({
  id: name,
  name,
  controls: null,
  ...more,
});

const LISTING = toListing(
  [
    {
      id: 'devices:a',
      brand: 'Brand A',
      devices: [
        device('Lamp 10', {
          type: 'light',
          state: 'on',
          room: 'the lounge',
          entityRef: 'resource:default/lamp-10',
        }),
        device('Lamp 2', { type: 'light', state: 'offline', room: 'OFFICE ' }),
        device('Hall', { type: 'thermostat', state: 'off', room: 'Hall' }),
      ],
    },
    {
      id: 'devices:b',
      brand: 'Brand B',
      devices: [
        device('Strip', {
          type: 'power-strip',
          state: 'on',
          otherNames: ['Monitor'],
          entityRef: 'resource:default/strip',
        }),
        device('Mystery'),
      ],
    },
  ],
  new Map([
    ['resource:default/lamp-10', ['Living room']],
    ['resource:default/strip', ['Office', 'Attic']],
  ]),
);

const filter = (filters: Partial<Filters>) =>
  filterDevices(LISTING, {
    name: '',
    room: [],
    brand: [],
    type: [],
    state: [],
    ...filters,
  }).map(({ name }) => name);

const group = (grouping: Grouping) =>
  groupDevices(LISTING, grouping).map(({ title, devices }) => [
    title,
    ...devices.map(({ name }) => name),
  ]);

describe('groupDevices', () => {
  it('groups by room, by the catalog first and then by the brand', () => {
    expect(group('room')).toEqual([
      ['Attic', 'Strip'],
      ['Hall', 'Hall'],
      ['Living room', 'Lamp 10'],
      ['Office', 'Lamp 2', 'Strip'],
      ['No room', 'Mystery'],
    ]);
  });

  it('groups by type', () => {
    expect(group('type')).toEqual([
      ['Light', 'Lamp 2', 'Lamp 10'],
      ['Power strip', 'Strip'],
      ['Thermostat', 'Hall'],
      ['Unknown', 'Mystery'],
    ]);
  });

  it('groups by brand', () => {
    expect(group('brand')).toEqual([
      ['Brand A', 'Hall', 'Lamp 2', 'Lamp 10'],
      ['Brand B', 'Mystery', 'Strip'],
    ]);
  });

  it('has all in one without a grouping', () => {
    expect(group('none')).toEqual([
      ['', 'Hall', 'Lamp 2', 'Lamp 10', 'Mystery', 'Strip'],
    ]);
  });
});

describe('filterDevices', () => {
  it('has all without filters', () => {
    expect(filter({})).toHaveLength(5);
  });

  it.each<[Partial<Filters>, string[]]>([
    [{ name: ' LAMP ' }, ['Lamp 2', 'Lamp 10']],
    [{ name: 'monitor' }, ['Strip']],
    [{ room: ['Office'] }, ['Lamp 2', 'Strip']],
    [{ room: ['No room', 'Attic'] }, ['Mystery', 'Strip']],
    [{ brand: ['Brand B'] }, ['Mystery', 'Strip']],
    [{ type: ['Light', 'Thermostat'] }, ['Hall', 'Lamp 2', 'Lamp 10']],
    [{ state: ['On'] }, ['Lamp 10', 'Strip']],
    [{ state: ['Offline'] }, ['Lamp 2']],
    [{ state: ['Unknown'] }, ['Mystery']],
    [{ state: ['On'], brand: ['Brand A'] }, ['Lamp 10']],
    [{ state: ['On'], name: 'hall' }, []],
  ])('filters by %j', (filters, expected) => {
    expect(filter(filters)).toEqual(expected);
  });
});

it('offers what there is, and what is chosen', () => {
  expect(optionsOf(LISTING, 'room', [])).toEqual([
    'Attic',
    'Hall',
    'Living room',
    'Office',
    'No room',
  ]);
  expect(optionsOf(LISTING, 'brand', ['Gone'])).toEqual([
    'Brand A',
    'Brand B',
    'Gone',
  ]);
});
