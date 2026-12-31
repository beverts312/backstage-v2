import { ResponseError } from '@backstage/errors';
import {
  applyDeviceChange,
  ControllableCapability,
  DeviceChange,
  DeviceItem,
  DeviceState,
  queueDeviceChange,
} from '@beverts312/backstage-plugin-smart-home-common';

/** When to send the changes to a capability. @public */
export interface ChangePace {
  /** How long to wait for another change before sending one. Each starts it again. */
  delayMs: number;
  /** The least time after one was sent until the next is. */
  intervalMs: number;
}

/** @public */
export type ChangePaces = Partial<
  Record<ControllableCapability, Partial<ChangePace>>
>;

const PACES: Record<ControllableCapability, ChangePace> = {
  // So that dragging a slider sends a few changes.
  light: { delayMs: 0, intervalMs: 100 },
  switch: { delayMs: 0, intervalMs: 100 },
  // So that quick clicks become one. Google allows five a minute.
  thermostat: { delayMs: 1_000, intervalMs: 0 },
};

/** When a thermostat has reported the temperatures that come with a new mode. */
const SETTLE_MS = 4_000;

/** Reads and changes one device. */
export interface DeviceClient {
  load(): Promise<DeviceItem>;
  /** Gives the device with its new state. */
  change(change: DeviceChange): Promise<DeviceItem>;
}

/** What to show for a device. @public */
export interface DeviceSnapshot {
  /**
   * With the state as it will be once the changes being made are done. After a
   * `loadError`, it only has the last readings, if there are any.
   */
  device?: DeviceItem;
  /** Why the device could not be loaded. */
  loadError?: Error;
  /** Why the last change failed. It is no longer in `device`. */
  changeError?: Error;
}

const capabilityOf = (change: DeviceChange) =>
  Object.keys(change)[0] as ControllableCapability;

/** Whether a change was for a state that the device doesn't have if another failed. */
function dependsOn(change: DeviceChange, failed: DeviceChange): boolean {
  if ('switch' in change && 'switch' in failed) {
    const { outlet } = failed.switch;
    return outlet === undefined || outlet === change.switch.outlet;
  }
  return capabilityOf(change) === capabilityOf(failed);
}

/** Whether a thermostat has yet to say which temperatures come with its mode. */
function isTargetMissing({ thermostat }: Partial<DeviceState>): boolean {
  return (
    thermostat?.mode !== undefined &&
    thermostat.mode !== 'off' &&
    thermostat.heatCelsius === undefined &&
    thermostat.coolCelsius === undefined
  );
}

/** Readings have a time, so they can stay while there are no new ones. */
function whatStays(
  device: DeviceItem | undefined,
  error: Error,
): DeviceItem | undefined {
  const isRefused =
    ResponseError.is(error) && [401, 403, 404].includes(error.statusCode);
  const { capabilities, entityRef, state } = device ?? {};
  if (isRefused || !entityRef || !state?.sensor || !capabilities?.sensor) {
    return undefined;
  }
  return {
    entityRef,
    capabilities,
    state: { reachable: state.reachable, sensor: state.sensor },
    ...(device?.staleAfterMs && { staleAfterMs: device.staleAfterMs }),
  };
}

/**
 * The state of one device, and changes to it.
 *
 * A change shows at once. One request is made at a time, and changes made meanwhile are
 * merged, so a slider can be dragged freely and its last position always wins.
 */
export class DeviceStore {
  private loadError?: Error;
  private changeError?: Error;
  private sending?: DeviceChange;
  private queued: DeviceChange[] = [];
  /** When the changes to a capability may be sent, unless there are more. */
  private readonly readyAt = new Map<ControllableCapability, number>();
  /** When the next change may be sent. */
  private nextChangeAt = -Infinity;
  private timer?: ReturnType<typeof setTimeout>;
  private settle?: ReturnType<typeof setTimeout>;
  private loading = false;
  private stale = false;
  private stopped = false;

  constructor(
    private readonly client: DeviceClient,
    private readonly onUpdate: (snapshot: DeviceSnapshot) => void,
    /** Shown until the state is loaded. */
    private device?: DeviceItem,
    private readonly paces: ChangePaces = {},
  ) {}

  /** Nothing is reported after this. Changes that wait are still sent. */
  stop() {
    this.stopped = true;
    clearTimeout(this.settle);
    this.readyAt.clear();
    this.sendNext();
  }

  /** Gets the state from the backend, after any change being made. */
  async load(): Promise<void> {
    this.stale = true;
    if (this.loading) {
      return;
    }
    this.loading = true;
    while (this.stale && !this.isBusy() && !this.stopped) {
      this.stale = false;
      let device: DeviceItem | undefined;
      let error: Error | undefined;
      try {
        device = await this.client.load();
      } catch (e) {
        error = e as Error;
      }
      if (this.isBusy()) {
        // This may be from before the change, so get it again after.
        this.stale = true;
      } else if (!this.stale) {
        this.device = error ? whatStays(this.device, error) : device;
        this.loadError = error;
        this.update();
      }
    }
    this.loading = false;
  }

  change(change: DeviceChange) {
    const capability = capabilityOf(change);
    this.queued = queueDeviceChange(this.queued, change);
    this.readyAt.set(
      capability,
      performance.now() + this.paceOf(capability).delayMs,
    );
    this.changeError = undefined;
    this.update();
    this.sendNext();
  }

  private paceOf(capability: ControllableCapability): ChangePace {
    return { ...PACES[capability], ...this.paces[capability] };
  }

  private isBusy() {
    return Boolean(this.sending || this.queued.length);
  }

  /** Sends the first change that may be, now or later. */
  private sendNext() {
    clearTimeout(this.timer);
    if (this.sending || !this.queued.length) {
      return;
    }
    const readyAt = (change: DeviceChange) =>
      this.readyAt.get(capabilityOf(change)) ?? -Infinity;
    // Those to one capability have the same time, so they stay in order.
    const next = this.queued.reduce((first, change) =>
      readyAt(change) < readyAt(first) ? change : first,
    );
    const wait = Math.max(readyAt(next), this.nextChangeAt) - performance.now();
    if (wait > 0) {
      this.timer = setTimeout(() => this.sendNext(), wait);
    } else {
      void this.send(next);
    }
  }

  private async send(change: DeviceChange): Promise<void> {
    this.queued = this.queued.filter(item => item !== change);
    this.sending = change;
    try {
      this.device = await this.client.change(change);
      this.loadError = undefined;
      this.reloadOnceSettled();
    } catch (error) {
      this.changeError = error as Error;
      this.queued = this.queued.filter(item => !dependsOn(item, change));
      // Part of it can have worked.
      this.stale = true;
    }
    this.nextChangeAt =
      performance.now() + this.paceOf(capabilityOf(change)).intervalMs;
    this.sending = undefined;
    this.update();
    this.sendNext();
    if (this.stale && !this.isBusy()) {
      await this.load();
    }
  }

  private reloadOnceSettled() {
    clearTimeout(this.settle);
    if (!this.stopped && isTargetMissing(this.device?.state ?? {})) {
      this.settle = setTimeout(() => this.load(), SETTLE_MS);
    }
  }

  private update() {
    if (this.stopped) {
      return;
    }
    let { device } = this;
    for (const change of [this.sending, ...this.queued]) {
      if (change && device?.state) {
        device = { ...device, state: applyDeviceChange(device.state, change) };
      }
    }
    this.onUpdate({
      device,
      loadError: this.loadError,
      changeError: this.changeError,
    });
  }
}
