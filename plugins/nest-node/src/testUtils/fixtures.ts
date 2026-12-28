import { ApiDevice, ApiTraits, THERMOSTAT_TYPE, TRAITS } from '../google';

const PROJECT_ID = 'fake-project';

/**
 * The fake account's config, and the IDs of its devices.
 *
 * @public
 */
export const FAKE_NEST = {
  projectId: PROJECT_ID,
  clientId: 'fake-client-id',
  clientSecret: 'fake-client-secret',
  refreshToken: 'fake-refresh-token',
  subscription: 'projects/fake/subscriptions/nest',
  /** What the fake always gives as an access token. */
  accessToken: 'fake-access-token',
  /** Heats and cools, and shows Fahrenheit. It only has the name of its room. */
  heatCool: 'FAKE_Living-Room_aBcDeFgHiJkLmNoPqRsTuVwXyZ-0123456789',
  /** Only heats, and shows Celsius. It has a name of its own. */
  heatOnly: 'FAKE_Bedroom_AbCdEfGhIjKlMnOpQrStUvWxYz-0123456789',
  /** Heats and cools, but has no connection. */
  offline: 'FAKE_Garage_aBcDeFgHiJkLmNoPqRsTuVwXyZ-0123456789',
  /** Not a thermostat. */
  camera: 'FAKE_Camera_aBcDeFgHiJkLmNoPqRsTuVwXyZ-0123456789',
} as const;

export interface Targets {
  heatCelsius?: number;
  coolCelsius?: number;
}

/** What the fake knows of a device. */
export interface FakeDevice {
  device: ApiDevice & { traits: ApiTraits };
  /** What each mode was last set to, which it goes back to. */
  targets: Record<string, Targets>;
}

export const deviceName = (id: string) =>
  `enterprises/${PROJECT_ID}/devices/${id}`;

function toDevice(id: string, type: string, room: string, traits: ApiTraits) {
  return {
    name: deviceName(id),
    type,
    traits,
    parentRelations: [
      {
        parent: `enterprises/${PROJECT_ID}/structures/fake-home/rooms/${room}`,
        displayName: room,
      },
    ],
  };
}

function thermostat(options: {
  id: string;
  room: string;
  name?: string;
  online?: boolean;
  scale: 'FAHRENHEIT' | 'CELSIUS';
  modes: string[];
  mode: string;
  temperature: number;
  humidity: number;
}): FakeDevice {
  const targets: Record<string, Targets> = {
    HEAT: { heatCelsius: 20 },
    COOL: { coolCelsius: 24 },
    HEATCOOL: { heatCelsius: 17.926147, coolCelsius: 24.011658 },
    OFF: {},
  };
  const canCool = options.modes.includes('COOL');
  return {
    targets,
    device: toDevice(options.id, THERMOSTAT_TYPE, options.room, {
      [TRAITS.info]: { customName: options.name ?? '' },
      [TRAITS.humidity]: { ambientHumidityPercent: options.humidity },
      [TRAITS.connectivity]: {
        status: options.online === false ? 'OFFLINE' : 'ONLINE',
      },
      'sdm.devices.traits.Fan': {},
      [TRAITS.mode]: { mode: options.mode, availableModes: options.modes },
      [TRAITS.eco]: {
        availableModes: ['OFF', 'MANUAL_ECO'],
        mode: 'OFF',
        heatCelsius: 9.9953,
        ...(canCool && { coolCelsius: 25.945282 }),
      },
      [TRAITS.hvac]: { status: 'OFF' },
      [TRAITS.settings]: { temperatureScale: options.scale },
      [TRAITS.setpoint]: { ...targets[options.mode] },
      [TRAITS.temperature]: { ambientTemperatureCelsius: options.temperature },
    }),
  };
}

/** The devices of a new fake account. The first is like the recorded one. */
export const fakeDevices = (): FakeDevice[] => [
  thermostat({
    id: FAKE_NEST.heatCool,
    room: 'Living room',
    scale: 'FAHRENHEIT',
    modes: ['HEAT', 'COOL', 'HEATCOOL', 'OFF'],
    mode: 'HEATCOOL',
    temperature: 19.199997,
    humidity: 23,
  }),
  thermostat({
    id: FAKE_NEST.heatOnly,
    room: 'Bedroom',
    name: 'Upstairs',
    scale: 'CELSIUS',
    modes: ['HEAT', 'OFF'],
    mode: 'HEAT',
    temperature: 20.5,
    humidity: 41,
  }),
  thermostat({
    id: FAKE_NEST.offline,
    room: 'Garage',
    online: false,
    scale: 'FAHRENHEIT',
    modes: ['HEAT', 'COOL', 'HEATCOOL', 'OFF'],
    mode: 'OFF',
    temperature: 12,
    humidity: 55,
  }),
  {
    targets: {},
    device: toDevice(
      FAKE_NEST.camera,
      'sdm.devices.types.CAMERA',
      'Front door',
      { [TRAITS.info]: { customName: '' } },
    ),
  },
];
