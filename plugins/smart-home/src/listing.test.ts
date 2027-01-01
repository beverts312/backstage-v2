import {
  DeviceItem,
  DeviceSpec,
  DeviceState,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  filterDevices,
  Filters,
  groupDevices,
  Grouping,
  isFiltered,
  isGrouping,
  NO_FILTERS,
  NO_PLACES,
  optionsOf,
  stateOf,
  toListing,
} from './listing';

const refOf = (name: string) =>
  `device:default/${name.toLocaleLowerCase().replaceAll(' ', '-')}`;
const device = (name: string, spec: Partial<DeviceSpec>) => ({
  entityRef: refOf(name),
  name,
  spec: { type: 'light', vendor: 'Acme', ...spec } as DeviceSpec,
});
const item = (name: string, state: Partial<DeviceState>): DeviceItem => ({
  entityRef: refOf(name),
  capabilities: {},
  state: { reachable: true, ...state },
});
const outlet = (name: string) => ({
  outlet: 1,
  name,
  on: true,
  protected: false,
});

const LISTING = toListing(
  [
    device('Lamp 10', {}),
    device('Lamp 2', {}),
    device('Hall', { type: 'thermostat' }),
    device('Strip', { type: 'power-strip', vendor: 'Other' }),
    device('Mystery', { type: 'accessory', vendor: undefined }),
    device('Hub', { type: 'bridge' }),
  ],
  new Map(
    [
      item('Lamp 10', { light: { on: true } }),
      item('Lamp 2', { reachable: false, light: { on: true } }),
      item('Hall', { thermostat: { mode: 'off' } }),
      item('Strip', {
        switch: { on: true, protected: false, outlets: [outlet('Monitor')] },
      }),
    ].map(each => [each.entityRef, each]),
  ),
  {
    ...NO_PLACES,
    namesOf: new Map([
      [refOf('Lamp 10'), ['Living room']],
      [refOf('Strip'), ['Office', 'Attic']],
    ]),
  },
);

const group = (grouping: Grouping) =>
  groupDevices(LISTING, grouping).map(({ title, devices }) => [
    title,
    ...devices.map(({ name }) => name),
  ]);

describe('groupDevices', () => {
  it.each<[Grouping, string[][]]>([
    [
      'room',
      [
        ['Attic', 'Strip'],
        ['Living room', 'Lamp 10'],
        ['Office', 'Strip'],
        ['Groups and bridges', 'Hub'],
        ['No room', 'Hall', 'Lamp 2', 'Mystery'],
      ],
    ],
    [
      'type',
      [
        ['Accessory', 'Mystery'],
        ['Bridge', 'Hub'],
        ['Light', 'Lamp 2', 'Lamp 10'],
        ['Power strip', 'Strip'],
        ['Thermostat', 'Hall'],
      ],
    ],
    [
      'vendor',
      [
        ['Acme', 'Hall', 'Hub', 'Lamp 2', 'Lamp 10'],
        ['Other', 'Strip'],
        ['Unknown', 'Mystery'],
      ],
    ],
    [
      'state',
      [
        ['Off', 'Hall'],
        ['Offline', 'Lamp 2'],
        ['On', 'Lamp 10', 'Strip'],
        ['Unknown', 'Hub', 'Mystery'],
      ],
    ],
    ['none', [['', 'Hall', 'Hub', 'Lamp 2', 'Lamp 10', 'Mystery', 'Strip']]],
  ])('groups by %s', (grouping, expected) => {
    expect(isGrouping(grouping)).toBe(true);
    expect(group(grouping)).toEqual(expected);
  });
});

it.each([
  [' hall ', undefined, 'place:default/hall'],
  // The user has to choose.
  ['Bath', undefined, undefined],
  ['Upstairs', undefined, undefined],
  [undefined, undefined, undefined],
  // It is in a place already.
  ['Hall', ['place:default/house'], undefined],
])('suggests a room for %j', (roomHint, refs, expected) => {
  const [listed] = toListing(
    [device('Lamp', {})],
    new Map([[refOf('Lamp'), { ...item('Lamp', {}), roomHint }]]),
    {
      ...NO_PLACES,
      refsOf: new Map(refs && [[refOf('Lamp'), refs]]),
      rooms: [
        { ref: 'place:default/hall', title: 'Hall' },
        { ref: 'place:default/bath', title: 'Bath' },
        { ref: 'place:default/cabin-bath', title: 'bath' },
      ],
    },
  );
  expect(listed.suggested?.ref).toBe(expected);
});

it.each<[Partial<Filters>, string[]]>([
  [{}, ['Hall', 'Hub', 'Lamp 2', 'Lamp 10', 'Mystery', 'Strip']],
  [{ name: ' LAMP ' }, ['Lamp 2', 'Lamp 10']],
  [{ name: 'monitor' }, ['Strip']],
  [{ room: ['No room', 'Attic'] }, ['Hall', 'Lamp 2', 'Mystery', 'Strip']],
  [{ vendor: ['Other', 'Unknown'] }, ['Mystery', 'Strip']],
  [{ type: ['Thermostat'] }, ['Hall']],
  [{ state: ['On'], vendor: ['Acme'] }, ['Lamp 10']],
  [{ state: ['On'], name: 'hall' }, []],
])('filters by %j', (filters, expected) => {
  expect(
    filterDevices(LISTING, { ...NO_FILTERS, ...filters }).map(
      ({ name }) => name,
    ),
  ).toEqual(expected);
});

describe('devices that need attention', () => {
  const hoursAgo = (hours: number) =>
    new Date(Date.now() - hours * 60 * 60_000).toISOString();
  const diagnosed = (diagnostics: DeviceState['diagnostics']) =>
    item('Lamp', { diagnostics });
  const unavailable = { reason: 'unavailable', message: '' } as const;
  it.each<[string, DeviceItem | undefined, boolean]>([
    ['is offline', item('Lamp', { reachable: false }), true],
    ['has a low battery', diagnosed({ batteryPercent: 20 }), true],
    ['has an empty battery', diagnosed({ batteryPercent: 0 }), true],
    ['was tampered with', diagnosed({ isTampered: true }), true],
    [
      'was tampered with an hour ago',
      diagnosed({ isTampered: true, tamperedAt: hoursAgo(1) }),
      true,
    ],
    [
      'was tampered with two days ago',
      diagnosed({ isTampered: true, tamperedAt: hoursAgo(48) }),
      false,
    ],
    ['is fine', diagnosed({ batteryPercent: 21, isTampered: false }), false],
    ['says nothing of itself', item('Lamp', {}), false],
    ['has no known state', undefined, false],
    [
      'was offline before its vendor was',
      { ...item('Lamp', { reachable: false }), problem: unavailable },
      false,
    ],
  ])('one that %s', (_, given, expected) => {
    const listing = toListing(
      [device('Lamp', {})],
      new Map(given && [[refOf('Lamp'), given]]),
      NO_PLACES,
    );
    const filters = { ...NO_FILTERS, needsAttention: true };
    expect(filterDevices(listing, filters)).toHaveLength(expected ? 1 : 0);
    expect(isFiltered(filters)).toBe(true);
  });
});

it('offers what there is, and what is chosen', () => {
  expect(optionsOf(LISTING, 'vendor', ['Gone'])).toEqual([
    'Acme',
    'Gone',
    'Other',
    'Unknown',
  ]);
});

describe('stateOf', () => {
  it.each<[string, DeviceItem | undefined, string]>([
    ['not loaded', undefined, 'Unknown'],
    ['a sensor', item('a', { sensor: {} }), 'Online'],
    ['a heating', item('a', { thermostat: { mode: 'heat' } }), 'On'],
    [
      'a lamp that is off, with a fan that is on',
      item('a', {
        light: { on: false },
        switch: { on: true, protected: false },
      }),
      'On',
    ],
    [
      'a light that says nothing',
      { ...item('a', {}), capabilities: { switch: {} } },
      'Unknown',
    ],
    [
      'readings from before',
      {
        ...item('a', { sensor: {} }),
        problem: { reason: 'unavailable', message: '' },
      },
      'Unknown',
    ],
  ])('of %s', (_, given, expected) => {
    expect(stateOf(given)).toBe(expected);
  });
});
