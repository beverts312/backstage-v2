import type { FakeUnifiClient, FakeUnifiDevice } from './FakeUnifiConsole';

/** Readable, valid IDs: `kind` is the first group and `n` the last. */
const id = (kind: string, n: number) =>
  `${kind.padEnd(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

/**
 * The fake console's API key and the UniFi IDs of what is on it.
 *
 * @public
 */
export const FAKE_UNIFI = {
  apiKey: 'fake-api-key',
  /** Home, with the internal reference `default`. It has all the clients. */
  home: id('51', 1),
  /** Cabin, with the internal reference `cabin01`. It has only a router. */
  cabin: id('51', 2),
  /** Home's router, which also reports that it can switch. */
  router: id('de', 1),
  switch: id('de', 2),
  /** An access point that also has switch ports. */
  livingRoomAccessPoint: id('de', 3),
  /** An access point without power. */
  gardenAccessPoint: id('de', 4),
  cabinRouter: id('de', 5),
  /** Wired: the fake Hue bridge of the Hue plugins, by its MAC address. */
  hueBridge: id('c1', 1),
  /** Wired. */
  mediaPlayer: id('c1', 2),
  /** Wireless. */
  doorbell: id('c1', 3),
  /** Wireless, with a randomized MAC address. */
  phone: id('c1', 4),
  /** VPN, so without a MAC address or uplink device. */
  vpnLaptop: id('c1', 5),
} as const;

const device = (
  deviceId: string,
  n: number,
  name: string,
  model: string,
  features: string[],
  state = 'ONLINE',
): FakeUnifiDevice => ({
  id: deviceId,
  name,
  model,
  supported: true,
  macAddress: `00:00:5E:00:53:0${n}`,
  ipAddress: `192.0.2.${n}`,
  state,
  firmwareVersion: '7.0.1',
  firmwareUpdatable: false,
  features,
  interfaces: [
    ...(features.includes('switching') ? ['ports'] : []),
    ...(features.includes('accessPoint') ? ['radios'] : []),
  ],
});

const client = (
  clientId: string,
  type: string,
  name: string,
  n: number,
  link?: { macAddress: string; uplinkDeviceId: string },
): FakeUnifiClient => ({
  type,
  id: clientId,
  name,
  connectedAt: `2026-01-02T03:04:0${n}Z`,
  ipAddress: `192.0.2.10${n}`,
  access: { type: 'DEFAULT' },
  ...link,
});

/** New copies, as the fake changes them. */
export const fakeSites = () => [
  {
    id: FAKE_UNIFI.home,
    internalReference: 'default',
    name: 'Home',
    devices: [
      device(FAKE_UNIFI.router, 1, 'Router', 'UDM Pro', [
        'switching',
        'gateway',
      ]),
      device(FAKE_UNIFI.switch, 2, 'Office switch', 'USW 24', ['switching']),
      device(
        FAKE_UNIFI.livingRoomAccessPoint,
        3,
        'Living room AP',
        'U6 In-Wall',
        ['accessPoint', 'switching'],
      ),
      device(
        FAKE_UNIFI.gardenAccessPoint,
        4,
        'Garden AP',
        'U6 Mesh',
        ['accessPoint'],
        'OFFLINE',
      ),
    ],
    clients: [
      client(FAKE_UNIFI.hueBridge, 'WIRED', 'Hue Bridge', 1, {
        macAddress: 'EC:B5:FA:00:00:01',
        uplinkDeviceId: FAKE_UNIFI.switch,
      }),
      client(FAKE_UNIFI.mediaPlayer, 'WIRED', 'Media player', 2, {
        macAddress: '00:00:5E:00:53:12',
        uplinkDeviceId: FAKE_UNIFI.livingRoomAccessPoint,
      }),
      client(FAKE_UNIFI.doorbell, 'WIRELESS', 'Doorbell', 3, {
        macAddress: '00:00:5E:00:53:13',
        uplinkDeviceId: FAKE_UNIFI.livingRoomAccessPoint,
      }),
      client(FAKE_UNIFI.phone, 'WIRELESS', "Jane's phone", 4, {
        macAddress: '02:00:5E:00:53:14',
        uplinkDeviceId: FAKE_UNIFI.livingRoomAccessPoint,
      }),
      client(FAKE_UNIFI.vpnLaptop, 'VPN', 'Travel laptop', 5),
    ],
  },
  {
    id: FAKE_UNIFI.cabin,
    internalReference: 'cabin01',
    name: 'Cabin',
    devices: [
      device(FAKE_UNIFI.cabinRouter, 5, 'Cabin router', 'UCG Ultra', [
        'gateway',
        'switching',
      ]),
    ],
    clients: [],
  },
];
