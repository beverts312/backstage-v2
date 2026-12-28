import {
  applyNestStateChange,
  mergeNestStateChanges,
  NestState,
  NestStateChange,
  NestThermostatWithState,
} from '@beverts312/backstage-plugin-nest-common';

/** So that quick clicks become one command. Google allows five a minute. */
export const CHANGE_DELAY_MS = 1_000;

/** When the backend knows the temperatures that come with a new mode. */
export const SETTLE_MS = 4_000;

/** Reads and changes one thermostat. */
export interface ThermostatClient {
  load(): Promise<NestThermostatWithState>;
  /** Gives the thermostat with its new state. */
  change(change: NestStateChange): Promise<NestThermostatWithState>;
}

/** What to show for a thermostat. */
export interface ThermostatSnapshot {
  /** With the state as it will be once the changes being made are done. */
  thermostat?: NestThermostatWithState;
  /** Why the thermostat could not be loaded. */
  loadError?: Error;
  /** Why the last change failed. It is no longer in `thermostat`. */
  changeError?: Error;
}

const isTargetMissing = ({ mode, heatCelsius, coolCelsius }: NestState) =>
  mode !== undefined &&
  mode !== 'off' &&
  heatCelsius === undefined &&
  coolCelsius === undefined;

/**
 * The state of one thermostat, and changes to it.
 *
 * A change shows at once, but is only sent when there was no other for a
 * moment. Those made meanwhile are merged with it, so the last value wins.
 */
export class ThermostatStore {
  private loadError?: Error;
  private changeError?: Error;
  private waiting?: NestStateChange;
  private sending?: NestStateChange;
  private delay?: ReturnType<typeof setTimeout>;
  private settle?: ReturnType<typeof setTimeout>;
  private loading = false;
  private stale = false;
  private stopped = false;

  constructor(
    private readonly client: ThermostatClient,
    private readonly onUpdate: (snapshot: ThermostatSnapshot) => void,
    private thermostat?: NestThermostatWithState,
  ) {}

  /** Nothing is reported after this. A change that waits is sent now. */
  stop() {
    this.stopped = true;
    clearTimeout(this.settle);
    clearTimeout(this.delay);
    this.delay = undefined;
    void this.send();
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
      let thermostat: NestThermostatWithState | undefined;
      let error: Error | undefined;
      try {
        thermostat = await this.client.load();
      } catch (e) {
        error = e as Error;
      }
      if (this.isBusy()) {
        // This may be from before the change, so get it again after.
        this.stale = true;
      } else if (!this.stale) {
        this.thermostat = thermostat;
        this.loadError = error;
        this.update();
      }
    }
    this.loading = false;
  }

  change(change: NestStateChange) {
    this.waiting = mergeNestStateChanges(this.waiting, change);
    this.changeError = undefined;
    this.update();
    clearTimeout(this.delay);
    this.delay = setTimeout(() => {
      this.delay = undefined;
      void this.send();
    }, CHANGE_DELAY_MS);
  }

  private isBusy() {
    return Boolean(this.waiting || this.sending);
  }

  private async send(): Promise<void> {
    // The end of the delay, or of what is being sent, calls this again.
    while (this.waiting && !this.sending && !this.delay) {
      this.sending = this.waiting;
      this.waiting = undefined;
      try {
        this.thermostat = await this.client.change(this.sending);
        this.loadError = undefined;
        this.reloadOnceSettled(this.thermostat.state);
      } catch (error) {
        this.changeError = error as Error;
        // What came after was for a state that it doesn't have.
        this.waiting = undefined;
        clearTimeout(this.delay);
        this.delay = undefined;
        this.stale = true;
      }
      this.sending = undefined;
      this.update();
    }
    if (this.stale && !this.isBusy()) {
      await this.load();
    }
  }

  private reloadOnceSettled(state: NestState) {
    clearTimeout(this.settle);
    if (!this.stopped && isTargetMissing(state)) {
      this.settle = setTimeout(() => this.load(), SETTLE_MS);
    }
  }

  private update() {
    if (this.stopped) {
      return;
    }
    let thermostat = this.thermostat;
    for (const change of [this.sending, this.waiting]) {
      if (change && thermostat) {
        const state = applyNestStateChange(thermostat.state, change);
        thermostat = { ...thermostat, state };
      }
    }
    this.onUpdate({
      thermostat,
      loadError: this.loadError,
      changeError: this.changeError,
    });
  }
}
