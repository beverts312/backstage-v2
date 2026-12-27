import {
  applyLightStateChange,
  LightStateChange,
  LightWithState,
  mergeLightStateChanges,
} from '@beverts312/backstage-plugin-lights-common';

/** So a slider drag sends a few changes. */
const DEFAULT_CHANGE_INTERVAL_MS = 100;

/**
 * Reads and changes one light, or one group of lights.
 *
 * @public
 */
export interface LightClient<TLight extends LightWithState = LightWithState> {
  load(): Promise<TLight>;
  /** Gives the light with its new state. */
  change(change: LightStateChange): Promise<TLight>;
}

/**
 * What to show for a light, or a group of lights.
 *
 * @public
 */
export interface LightSnapshot<TLight extends LightWithState = LightWithState> {
  /** With the state as it will be once the changes being made are done. */
  light?: TLight;
  /** Why the light could not be loaded. */
  loadError?: Error;
  /** Why the last change failed. It is no longer in `light`. */
  changeError?: Error;
}

/**
 * The state of one light or group, and changes to it.
 *
 * A change shows at once. One request is made at a time, and changes made
 * meanwhile are merged into the next, so a slider can be dragged freely and
 * its last position always wins.
 */
export class LightStore<TLight extends LightWithState> {
  private loadError?: Error;
  private changeError?: Error;
  private sending?: LightStateChange;
  private queued?: LightStateChange;
  private busy = false;
  /** When the next change may be sent. */
  private nextChangeAt = -Infinity;
  private loading = false;
  private stale = false;
  private stopped = false;

  constructor(
    private readonly client: LightClient<TLight>,
    private readonly onUpdate: (snapshot: LightSnapshot<TLight>) => void,
    private light?: TLight,
    /** The least time between two changes. */
    private readonly changeIntervalMs = DEFAULT_CHANGE_INTERVAL_MS,
  ) {}

  /** Nothing is reported after this. A change being dragged is still sent. */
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
      let light: TLight | undefined;
      let error: Error | undefined;
      try {
        light = await this.client.load();
      } catch (e) {
        error = e as Error;
      }
      if (this.busy) {
        // This may be from before the change, so get it again after.
        this.stale = true;
      } else if (!this.stale) {
        this.light = light;
        this.loadError = error;
        this.update();
      }
    }
    this.loading = false;
  }

  async change(change: LightStateChange): Promise<void> {
    this.queued = mergeLightStateChanges(this.queued, change);
    this.changeError = undefined;
    this.update();
    if (this.busy) {
      return;
    }
    this.busy = true;
    while (this.queued) {
      const wait = this.nextChangeAt - performance.now();
      if (wait > 0) {
        await new Promise(resolve => setTimeout(resolve, wait));
      }
      this.sending = this.queued;
      this.queued = undefined;
      try {
        this.light = await this.client.change(this.sending);
        this.loadError = undefined;
      } catch (error) {
        this.changeError = error as Error;
        this.queued = undefined;
        this.stale = true;
      }
      this.nextChangeAt = performance.now() + this.changeIntervalMs;
      this.sending = undefined;
      this.update();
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
    let light = this.light;
    for (const change of [this.sending, this.queued]) {
      if (change && light?.state) {
        light = { ...light, state: applyLightStateChange(light.state, change) };
      }
    }
    this.onUpdate({
      light,
      loadError: this.loadError,
      changeError: this.changeError,
    });
  }
}
