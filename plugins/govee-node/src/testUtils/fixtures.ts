import { ApiDevice } from '../CloudApi';

/**
 * The fake account's API key, and the IDs of its devices.
 *
 * @public
 */
export const FAKE_GOVEE = {
  apiKey: 'fake-api-key',
  /** Color and white light, which also has local control. */
  colorLight: 'AA:BB:CC:DD:EE:FF:00:01',
  /** Color and white light, only through the cloud. */
  cloudLight: 'AA:BB:CC:DD:EE:FF:00:02',
  /** White light: on, off and brightness only. */
  whiteLight: 'AA:BB:CC:DD:EE:FF:00:03',
  /** A color light without power. */
  offlineLight: 'AA:BB:CC:DD:EE:FF:00:04',
  /** Not a light. */
  thermometer: 'AA:BB:CC:DD:EE:FF:00:05',
  /** Two lights as a group from the app, which Govee lists as a light. */
  group: '1234567',
} as const;

/** What the fake knows of a device. */
export interface FakeDevice {
  device: ApiDevice;
  online: boolean;
  /** By the instance of the capability. */
  values: Record<string, number>;
}

const range = (type: string, instance: string, min: number, max: number) => ({
  type: `devices.capabilities.${type}`,
  instance,
  parameters: { dataType: 'INTEGER', range: { min, max, precision: 1 } },
});
const POWER = {
  type: 'devices.capabilities.on_off',
  instance: 'powerSwitch',
  parameters: {
    dataType: 'ENUM',
    options: [
      { name: 'on', value: 1 },
      { name: 'off', value: 0 },
    ],
  },
};
const BRIGHTNESS = range('range', 'brightness', 1, 100);
const WHITE = [POWER, BRIGHTNESS];
const COLOR = [
  ...WHITE,
  range('color_setting', 'colorRgb', 0, 0xffffff),
  range('color_setting', 'colorTemperatureK', 2000, 9000),
  {
    type: 'devices.capabilities.dynamic_scene',
    instance: 'lightScene',
    parameters: { dataType: 'ENUM', options: [] },
  },
];

const fake = (
  device: string,
  sku: string,
  deviceName: string,
  capabilities: ApiDevice['capabilities'],
  values: Record<string, number>,
  { online = true, type = 'light' } = {},
): FakeDevice => ({
  device: {
    sku,
    device,
    deviceName,
    type: `devices.types.${type}`,
    capabilities: structuredClone(capabilities),
  },
  online,
  values,
});

/** Everything in a new fake account. */
export const fakeDevices = (): FakeDevice[] => [
  fake(FAKE_GOVEE.colorLight, 'H6199', 'TV backlight', COLOR, {
    powerSwitch: 1,
    brightness: 50,
    colorRgb: 0xff0000,
    colorTemperatureK: 0,
  }),
  fake(FAKE_GOVEE.cloudLight, 'H6008', 'Reading lamp', COLOR, {
    powerSwitch: 1,
    brightness: 80,
    colorRgb: 0xffffff,
    colorTemperatureK: 2700,
  }),
  fake(FAKE_GOVEE.whiteLight, 'H6000', 'Hallway', WHITE, {
    powerSwitch: 0,
    brightness: 30,
  }),
  fake(
    FAKE_GOVEE.offlineLight,
    'H7021',
    'Garden lights',
    COLOR,
    {
      powerSwitch: 1,
      brightness: 100,
      colorRgb: 0x00ff00,
      colorTemperatureK: 0,
    },
    { online: false },
  ),
  fake(
    FAKE_GOVEE.thermometer,
    'H5179',
    'Fridge',
    [
      {
        type: 'devices.capabilities.property',
        instance: 'sensorTemperature',
      },
    ],
    { sensorTemperature: 39.2 },
    { type: 'thermometer' },
  ),
  fake(FAKE_GOVEE.group, 'SameModeGroup', 'Living room', COLOR, {}),
];
