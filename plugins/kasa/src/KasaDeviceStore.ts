import {
  KasaDevice,
  KasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';

/** So a slider drag sends a few changes. */
const CHANGE_INTERVAL_MS = 100;

export interface KasaDeviceClient {
  load(): Promise<KasaDevice>;
  /** Gives the device with its new state. */
  change(change: KasaStateChange): Promise<KasaDevice>;
}

/** What to show for a device. */
export interface KasaDeviceSnapshot {
  /** With the state as it will be once the changes being made are done. */
  device?: KasaDevice;
  /** Why the device could not be loaded. */
  loadError?: Error;
  /** Why the last change failed. It is no longer in `device`. */
  changeError?: Error;
}

/** The device as it is after a change. */
function applyChange(device: KasaDevice, change: KasaStateChange): KasaDevice {
  const { brightness, outlet } = change;
  const on = change.on ?? (brightness !== undefined || device.on);
  if (!device.outlets) {
    return { ...device, on, ...(brightness !== undefined && { brightness }) };
  }
  const outlets = device.outlets.map(item =>
    outlet === undefined || item.outlet === outlet
      ? { ...item, on: on ?? item.on }
      : item,
  );
  return { ...device, outlets, on: outlets.some(item => item.on) };
}

/** The later one wins. */
function mergeChanges(
  first: KasaStateChange,
  second: KasaStateChange,
): KasaStateChange {
  if (second.on === false) {
    return second;
  }
  const merged = { ...first, ...second };
  if (second.brightness !== undefined) {
    // It turns the device on again.
    delete merged.on;
  }
  return merged;
}

/**
 * The state of one device, and changes to it.
 *
 * A change shows at once. One request is made at a time, and changes made
 * meanwhile are merged for each outlet, so the last one always wins.
 */
export class KasaDeviceStore {
  private loadError?: Error;
  private changeError?: Error;
  private sending?: KasaStateChange;
  /** At most one for each outlet. */
  private queued: KasaStateChange[] = [];
  private busy = false;
  private loading = false;
  private stale = false;
  private stopped = false;

  constructor(
    private readonly client: KasaDeviceClient,
    private readonly onUpdate: (snapshot: KasaDeviceSnapshot) => void,
    /** Shown until the state is loaded. */
    private device?: KasaDevice,
  ) {}

  /** Nothing is reported after this. Changes that were made are still sent. */
  stop() {
    this.stopped = true;
  }

  /** Gets the state from the backend, after any change being made. */
  async load(): Promise<void> {
    this.stale = true;
    if (this.loading) {
      return;
    }
    this.loading = true;
    while (this.stale && !this.busy && !this.stopped) {
      this.stale = false;
      let device: KasaDevice | undefined;
      let error: Error | undefined;
      try {
        device = await this.client.load();
      } catch (e) {
        error = e as Error;
      }
      if (this.busy) {
        // This may be from before the change, so get it again after.
        this.stale = true;
      } else if (!this.stale) {
        this.device = device;
        this.loadError = error;
        this.update();
      }
    }
    this.loading = false;
  }

  async change(change: KasaStateChange): Promise<void> {
    const same = this.queued.findIndex(
      ({ outlet }) => outlet === change.outlet,
    );
    if (same === -1) {
      this.queued.push(change);
    } else {
      this.queued[same] = mergeChanges(this.queued[same], change);
    }
    this.changeError = undefined;
    this.update();
    if (this.busy) {
      return;
    }
    this.busy = true;
    while (this.queued.length) {
      this.sending = this.queued.shift()!;
      try {
        this.device = await this.client.change(this.sending);
        this.loadError = undefined;
      } catch (error) {
        this.changeError = error as Error;
        this.stale = true;
      }
      this.sending = undefined;
      this.update();
      await new Promise(resolve => {
        setTimeout(resolve, CHANGE_INTERVAL_MS);
      });
    }
    this.busy = false;
    if (this.stale) {
      await this.load();
    }
  }

  private update() {
    if (this.stopped) {
      return;
    }
    let { device } = this;
    for (const change of [this.sending, ...this.queued]) {
      if (change && device) {
        device = applyChange(device, change);
      }
    }
    this.onUpdate({
      device,
      loadError: this.loadError,
      changeError: this.changeError,
    });
  }
}
