import {
  ClipConnectivity,
  ClipDevice,
  ClipGroup,
  ClipLight,
  ClipResource,
} from '../clip';

/** Readable, valid IDs: `kind` is the first group and `n` the last. */
const id = (kind: string, n: number) =>
  `${kind.padEnd(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

/**
 * The fake bridge's settings and the resource IDs of what is on it.
 *
 * @public
 */
export const FAKE_HUE = {
  bridgeId: 'ecb5fafffe000001',
  applicationKey: 'fake-application-key',
  /** The bridge itself. */
  bridge: id('de', 1),
  /** Color and white light. */
  colorLight: id('de', 2),
  /** White light with a temperature, no color. */
  whiteLight: id('de', 3),
  /** A smart plug: on and off only. */
  plug: id('de', 4),
  /** A color light without power. */
  unreachableLight: id('de', 5),
  /** A dimmer switch. */
  dimmerSwitch: id('de', 6),
  /** Office: the color light, the white light and the switch. */
  room: id('a0', 1),
  /** Downstairs: the color light and the plug. */
  zone: id('b0', 1),
} as const;

const GAMUT_C = {
  red: { x: 0.6915, y: 0.3083 },
  green: { x: 0.17, y: 0.7 },
  blue: { x: 0.1532, y: 0.0475 },
};
const MIREK_SCHEMA = { mirek_minimum: 153, mirek_maximum: 500 };

type LightState = Pick<
  ClipLight,
  'on' | 'dimming' | 'color' | 'color_temperature'
>;

function device(options: {
  n: number;
  name: string;
  product: string;
  model: string;
  archetype?: string;
  light?: LightState;
  reachable?: boolean;
  service?: string;
}): ClipResource[] {
  const { n, name, product, model, light, reachable = true } = options;
  const owner = { rid: id('de', n), rtype: 'device' };
  const services: ClipResource[] = [
    ...(light
      ? [
          {
            id: id('11', n),
            type: 'light',
            owner,
            metadata: { name },
            ...light,
          },
        ]
      : []),
    ...(options.service
      ? [{ id: id('5e', n), type: options.service, owner }]
      : []),
    {
      id: id('2c', n),
      type: 'zigbee_connectivity',
      owner,
      status: reachable ? 'connected' : 'connectivity_issue',
    } as ClipConnectivity,
  ];
  return [
    {
      id: owner.rid,
      type: 'device',
      product_data: {
        model_id: model,
        manufacturer_name: 'Signify Netherlands B.V.',
        product_name: product,
        product_archetype: options.archetype ?? 'unknown_archetype',
      },
      metadata: { name },
      services: services.map(s => ({ rid: s.id, rtype: s.type })),
    } as ClipDevice,
    ...services,
  ];
}

function group(
  type: 'room' | 'zone',
  groupId: string,
  serviceId: string,
  name: string,
  children: ClipGroup['children'],
): ClipResource[] {
  return [
    {
      id: groupId,
      type,
      metadata: { name },
      children,
      services: [{ rid: serviceId, rtype: 'grouped_light' }],
    } as ClipGroup,
    {
      id: serviceId,
      type: 'grouped_light',
      owner: { rid: groupId, rtype: type },
      on: { on: false },
      dimming: { brightness: 0 },
    },
  ];
}

export const fakePlug = (n: number, name: string) =>
  device({
    n,
    name,
    product: 'Hue smart plug',
    model: 'LOM001',
    archetype: 'plug',
    light: { on: { on: false } },
  });

/** Everything on a new fake bridge. The group states are filled in later. */
export function fakeResources(): ClipResource[] {
  return [
    ...device({
      n: 1,
      name: 'Hue Bridge',
      product: 'Hue Bridge',
      model: 'BSB002',
      service: 'bridge',
    }),
    ...device({
      n: 2,
      name: 'Desk lamp',
      product: 'Hue color lamp',
      model: 'LCA001',
      light: {
        on: { on: true },
        dimming: { brightness: 60 },
        color: { xy: { x: 0.4575, y: 0.4099 }, gamut: GAMUT_C },
        color_temperature: {
          mirek: 366,
          mirek_valid: true,
          mirek_schema: MIREK_SCHEMA,
        },
      },
    }),
    ...device({
      n: 3,
      name: 'Ceiling light',
      product: 'Hue ambiance lamp',
      model: 'LTA001',
      light: {
        on: { on: false },
        dimming: { brightness: 80 },
        color_temperature: {
          mirek: 250,
          mirek_valid: true,
          mirek_schema: MIREK_SCHEMA,
        },
      },
    }),
    ...fakePlug(4, 'Coffee machine'),
    ...device({
      n: 5,
      name: 'Garage light',
      product: 'Hue color lamp',
      model: 'LCA001',
      reachable: false,
      light: {
        on: { on: true },
        dimming: { brightness: 100 },
        color: { xy: { x: 0.675, y: 0.322 }, gamut: GAMUT_C },
        color_temperature: {
          mirek: null,
          mirek_valid: false,
          mirek_schema: MIREK_SCHEMA,
        },
      },
    }),
    ...device({
      n: 6,
      name: 'Office switch',
      product: 'Hue dimmer switch',
      model: 'RWL022',
      service: 'button',
    }),
    ...group('room', FAKE_HUE.room, id('6a', 1), 'Office', [
      { rid: FAKE_HUE.colorLight, rtype: 'device' },
      { rid: FAKE_HUE.whiteLight, rtype: 'device' },
      { rid: FAKE_HUE.dimmerSwitch, rtype: 'device' },
    ]),
    ...group('zone', FAKE_HUE.zone, id('6b', 1), 'Downstairs', [
      { rid: id('11', 2), rtype: 'light' },
      { rid: id('11', 4), rtype: 'light' },
    ]),
  ];
}
