import type { FakeProtectDevice } from './FakeProtectConsole';

/** Valid IDs, with `kind` before the number. */
const id = (kind: string, n: number) => `${kind}${n}`.padStart(24, '0');

/**
 * The fake console's API key and the Protect IDs of what is on it.
 *
 * @public
 */
export const FAKE_PROTECT = {
  apiKey: 'fake-api-key',
  recorder: id('a', 1),
  /** On a window. Has every measure. */
  sensor: id('b', 1),
  /** On a door. Only measures whether it is open. */
  doorSensor: id('b', 2),
  /** Only detects leaks. */
  leakSensor: id('b', 3),
  /** Measures temperature and humidity. Is offline, and its battery is low. */
  offlineSensor: id('b', 4),
  camera: id('c', 1),
  offlineCamera: id('c', 2),
  /** Paired with `camera`. */
  floodlight: id('d', 1),
} as const;

/** When everything last changed, before the fake started. */
const BEFORE = Date.parse('2026-01-02T03:04:05Z');
const mac = (n: number) => `00005E0053${n.toString(16).toUpperCase()}`;

const sensor = (
  deviceId: string,
  n: number,
  name: string,
  measures: string[],
  change: object,
): FakeProtectDevice => ({
  id: deviceId,
  modelKey: 'sensor',
  state: 'CONNECTED',
  name,
  type: 'UP Sense',
  guid: null,
  mac: mac(n),
  mountType: 'none',
  batteryStatus: { percentage: 85, isLow: false },
  featureFlags: Object.fromEntries(
    [...measures, 'tamper'].map(key => [key, { channelCount: 1 }]),
  ),
  stats: {
    light: { value: null, status: 'unknown' },
    humidity: { value: null, status: 'unknown' },
    temperature: { value: null, status: 'unknown' },
  },
  lightSettings: { isEnabled: measures.includes('light') },
  humiditySettings: { isEnabled: measures.includes('humidity') },
  temperatureSettings: { isEnabled: measures.includes('temperature') },
  motionSettings: { isEnabled: measures.includes('motion') },
  leakSettings: {
    isInternalEnabled: measures.includes('waterLeak'),
    isExternalEnabled: false,
  },
  isOpened: null,
  openStatusChangedAt: null,
  isMotionDetected: false,
  motionDetectedAt: null,
  leakDetectedAt: null,
  externalLeakDetectedAt: null,
  alarmTriggeredAt: null,
  tamperingDetectedAt: null,
  isMountedIncorrectly: null,
  ...change,
});

const camera = (
  deviceId: string,
  n: number,
  name: string,
  state: string,
): FakeProtectDevice => ({
  id: deviceId,
  modelKey: 'camera',
  state,
  name,
  type: 'G5 Bullet',
  guid: null,
  mac: mac(n),
  isMicEnabled: true,
  videoMode: 'default',
  hdrType: 'off',
  featureFlags: {
    supportFullHdSnapshot: true,
    hasHdr: true,
    smartDetectTypes: ['person', 'vehicle', 'animal'],
    smartDetectAudioTypes: [],
    videoModes: ['default'],
    hasMic: true,
    hasLedStatus: true,
    hasSpeaker: false,
  },
  smartDetectSettings: { objectTypes: ['person'], audioTypes: [] },
  hasPackageCamera: false,
});

/**
 * New copies, as the fake changes them. The recorder, the camera and the messages were
 * compared with a real console; see docs/official-api.md. Sensors and floodlights are as
 * Ubiquiti documents them.
 */
export const fakeDevices = (): FakeProtectDevice[] => [
  {
    id: FAKE_PROTECT.recorder,
    modelKey: 'nvr',
    name: 'Home recorder',
    type: 'UDR7',
    guid: null,
    // The router of FakeUnifiConsole, as it is the same machine.
    mac: '00005E005301',
    featureFlags: { useExternalAlarmManager: false },
  },
  sensor(
    FAKE_PROTECT.sensor,
    0x41,
    'Bathroom window',
    ['temperature', 'humidity', 'light', 'motion', 'open', 'waterLeak'],
    {
      mountType: 'window',
      isOpened: false,
      openStatusChangedAt: BEFORE,
      stats: {
        light: { value: 120, status: 'neutral' },
        humidity: { value: 55, status: 'neutral' },
        temperature: { value: 21.5, status: 'neutral' },
      },
    },
  ),
  sensor(FAKE_PROTECT.doorSensor, 0x42, 'Back door', ['open'], {
    mountType: 'door',
    isOpened: false,
    openStatusChangedAt: BEFORE,
  }),
  sensor(FAKE_PROTECT.leakSensor, 0x43, 'Under the sink', ['waterLeak'], {
    mountType: 'leak',
  }),
  sensor(
    FAKE_PROTECT.offlineSensor,
    0x44,
    'Garage',
    ['temperature', 'humidity'],
    {
      state: 'DISCONNECTED',
      batteryStatus: { percentage: 4, isLow: true },
      stats: {
        light: { value: null, status: 'unknown' },
        humidity: { value: 60, status: 'neutral' },
        temperature: { value: 9, status: 'neutral' },
      },
    },
  ),
  camera(FAKE_PROTECT.camera, 0x51, 'Back yard camera', 'CONNECTED'),
  camera(FAKE_PROTECT.offlineCamera, 0x52, 'Garage camera', 'DISCONNECTED'),
  {
    id: FAKE_PROTECT.floodlight,
    modelKey: 'light',
    state: 'CONNECTED',
    name: 'Back yard floodlight',
    type: 'UP FloodLight',
    guid: null,
    mac: mac(0x61),
    lightModeSettings: { mode: 'motion', enableAt: 'dark' },
    isDark: false,
    isLightOn: false,
    isLightForceEnabled: false,
    lastMotion: null,
    isPirMotionDetected: false,
    camera: FAKE_PROTECT.camera,
  },
];
