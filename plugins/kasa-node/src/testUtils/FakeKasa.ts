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

/** The name of a device of `FakeKasa`. @public */
export type FakeKasaName = keyof ReturnType<typeof createInfos>;

const ids = createInfos();

/** The device IDs of `FakeKasa`, and what config protects. @public */
export const FAKE_KASA = {
  plug: ids.plug.deviceId as string,
  strip: ids.strip.deviceId as string,
  /** The outlets of the strip. The third is the protected one. */
  outlets: ids.strip.children.map(({ id }: { id: string }) => id) as string[],
  switch: ids.switch.deviceId as string,
  dimmer: ids.dimmer.deviceId as string,
  offline: ids.offline.deviceId as string,
  /** For `kasa.protected`: the third outlet of the strip. */
  protected: ['00:00:5e:00:53:32/3'],
} as const;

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

  /** `ports` are for the devices in the order above. Default: free ones. */
  static async start(options: { ports?: number[] } = {}): Promise<FakeKasa> {
    const infos = Object.entries(createInfos());
    const results = await Promise.allSettled(
      infos.map(([, info], i) =>
        FakeKasaDevice.start(info, options.ports?.[i]),
      ),
    );
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (failed) {
      await Promise.all(
        results.map(result =>
          result.status === 'fulfilled' ? result.value.close() : undefined,
        ),
      );
      throw failed.reason;
    }
    const devices = Object.fromEntries(
      results.map((result, i) => [
        infos[i][0],
        (result as PromiseFulfilledResult<FakeKasaDevice>).value,
      ]),
    ) as Record<FakeKasaName, FakeKasaDevice>;
    devices.offline.set({ online: false });
    return new FakeKasa(devices);
  }

  /** What to put under `kasa` in config. */
  get config(): { hosts: string[]; protected: string[] } {
    return {
      hosts: [
        ...Object.values(this.devices).map(({ host }) => host),
        NEEDS_LOGIN,
      ],
      protected: [...FAKE_KASA.protected],
    };
  }

  async close(): Promise<void> {
    await Promise.all(
      Object.values(this.devices).map(device => device.close()),
    );
  }
}
