/** The app, the account and the devices of a `FakeRing`. @public */
export const FAKE_RING = {
  clientId: 'fake-client-id',
  clientSecret: 'fake-client-secret',
  hmacKey: 'fake-hmac-key',
  accountId: 'ava1.ring.account.FAKE',
  email: 'jane@example.com',
  /** What the first link has. The refresh token works once. */
  accessToken: 'fake-access-token-1',
  refreshToken: 'fake-refresh-token-1',
  hardwareId: '00000000-0000-4000-8000-000000000000',
  /** Has a button, and mains power. */
  doorbell: 'ava1.ring.device.FAKE-Doorbell',
  batteryCamera: 'ava1.ring.device.FAKE-Battery',
  wiredCamera: 'ava1.ring.device.FAKE-Wired',
  /** Has no events and no snapshot. */
  offlineCamera: 'ava1.ring.device.FAKE-Offline',
} as const;

export interface FakeDevice {
  id: string;
  name: string;
  online: boolean;
  hasButton: boolean;
  hasBattery: boolean;
}

export const fakeDevices = (): FakeDevice[] => [
  {
    id: FAKE_RING.doorbell,
    name: 'Front door',
    online: true,
    hasButton: true,
    hasBattery: false,
  },
  {
    id: FAKE_RING.batteryCamera,
    name: 'Garden',
    online: true,
    hasButton: false,
    hasBattery: true,
  },
  {
    id: FAKE_RING.wiredCamera,
    name: 'Driveway',
    online: true,
    hasButton: false,
    hasBattery: false,
  },
  {
    id: FAKE_RING.offlineCamera,
    name: 'Shed',
    online: false,
    hasButton: false,
    hasBattery: true,
  },
];

export interface FakeRecording {
  id: string;
  deviceId: string;
  type: 'motion' | 'ding' | 'on_demand';
  /** In ms since 1970. */
  start: number;
  end: number;
  preroll: number | null;
}

const MINUTE = 60_000;

/** What happened in the hours before the fake started. */
export function pastRecordings(now: number): FakeRecording[] {
  const { doorbell, batteryCamera, wiredCamera } = FAKE_RING;
  const past = (
    deviceId: string,
    type: FakeRecording['type'],
    minutesAgo: number,
    seconds: number,
    preroll: number | null = null,
  ): Omit<FakeRecording, 'id'> => {
    const start = now - minutesAgo * MINUTE;
    return { deviceId, type, start, end: start + seconds * 1000, preroll };
  };
  return [
    past(doorbell, 'ding', 12, 30, 4000),
    past(doorbell, 'motion', 13, 25, 4000),
    past(doorbell, 'motion', 95, 14),
    past(doorbell, 'ding', 260, 30, 0),
    past(doorbell, 'motion', 261, 40),
    past(doorbell, 'on_demand', 500, 60),
    past(doorbell, 'motion', 1500, 18),
    past(batteryCamera, 'motion', 47, 20, 4000),
    past(batteryCamera, 'motion', 1310, 12),
    past(wiredCamera, 'motion', 31, 22),
    past(wiredCamera, 'on_demand', 180, 45),
    // Has to be downloaded in parts.
    past(wiredCamera, 'motion', 400, 20 * 60),
  ].map((recording, i) => ({ id: `ava1.ring.event.FAKE-${i}`, ...recording }));
}
