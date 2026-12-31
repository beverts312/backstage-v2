import { KasaDeviceSource, KasaDeviceType } from '../types';
import { FakeKasaDevice } from './FakeKasaDevice';
import { stripSysinfo, sysinfo } from './sysinfo';

const createInfos = () => ({
  plug: sysinfo('31', { alias: 'Coffee machine' }),
  strip: stripSysinfo('32', ['Monitor', 'Desk lamp', 'Freezer'], {
    alias: 'Desk strip',
    model: 'KP303(US)',
  }),
  switch: sysinfo('33', {
    alias: 'Porch light',
    model: 'HS200(US)',
    relay_state: 1,
  }),
  dimmer: sysinfo('34', {
    alias: 'Dining room',
    model: 'HS220(US)',
    brightness: 60,
    rssi: -78,
  }),
  offline: sysinfo('35', { alias: 'Garage fan', model: 'HS105(US)' }),
});

/** The name of a device of `FakeKasa` that runs. @public */
export type FakeKasaName = keyof ReturnType<typeof createInfos>;

const macAddressOf = (info: { mac?: unknown }) =>
  String(info.mac).toLowerCase();

/** The IDs of the devices of `FakeKasa`, which are their MAC addresses. @public */
export const FAKE_KASA = {
  ...Object.fromEntries(
    Object.entries(createInfos()).map(([name, info]) => [
      name,
      macAddressOf(info),
    ]),
  ),
  login: '00:00:5e:00:53:36',
} as Readonly<Record<FakeKasaName | 'login', string>>;

/** What the catalog says of these, as it is in `examples/kasa.yaml` of the dev backend. */
const TYPES: Partial<Record<string, KasaDeviceType>> = {
  strip: 'power-strip',
  switch: 'switch',
  dimmer: 'dimmer',
};

/**
 * Nothing listens at this port, so it refuses connections. So do devices whose
 * firmware needs a TP-Link login.
 */
const NEEDS_LOGIN = '127.0.0.1:1';

/**
 * A home with fake Kasa devices: a plug, a strip, a switch, a dimmer, one that
 * is offline, and one that needs a login. Each has a port of its own, so any
 * number of these can run at the same time.
 *
 * @public
 */
export class FakeKasa {
  private constructor(readonly devices: Record<FakeKasaName, FakeKasaDevice>) {}

  static async start(): Promise<FakeKasa> {
    const devices = Object.fromEntries(
      await Promise.all(
        Object.entries(createInfos()).map(async ([name, info]) => [
          name,
          await FakeKasaDevice.start(info),
        ]),
      ),
    ) as Record<FakeKasaName, FakeKasaDevice>;
    devices.offline.set({ online: false });
    return new FakeKasa(devices);
  }

  /** For `setDevices`. The third outlet of the strip is protected. */
  get sources(): KasaDeviceSource[] {
    return [
      ...Object.entries(this.devices).map(([name, { host, info }]) => ({
        deviceId: macAddressOf(info),
        name: info.alias as string,
        type: TYPES[name] ?? 'plug',
        host,
        protected: name === 'strip' && [3],
      })),
      {
        deviceId: FAKE_KASA.login,
        name: 'Hallway lamp',
        type: 'plug',
        host: NEEDS_LOGIN,
        protected: false,
      },
    ];
  }

  async close(): Promise<void> {
    await Promise.all(
      Object.values(this.devices).map(device => device.close()),
    );
  }
}
