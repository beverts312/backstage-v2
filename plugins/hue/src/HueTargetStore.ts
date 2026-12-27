import {
  HueResourceWithState,
  HueState,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { HueApi } from './api';

/** The least time between two changes, so a slider drag sends a few of them. */
const CHANGE_INTERVAL_MS = 100;

/** What to show for a light, room or zone. */
export interface HueTargetSnapshot {
  /** With the state as it will be once the changes being made are done. */
  resource?: HueResourceWithState;
  /** Why the resource could not be loaded. */
  loadError?: Error;
  /** Why the last change failed. It is no longer in `resource`. */
  changeError?: Error;
}

/** One change that does what `first` and then `second` would. */
export function mergeChanges(
  first: HueStateChange | undefined,
  second: HueStateChange,
): HueStateChange {
  if (second.on === false) {
    return { on: false };
  }
  const merged = { ...first, ...second };
  if (merged.on === false) {
    // Setting anything else turns the light on again.
    merged.on = true;
  }
  if (second.color) {
    delete merged.temperature;
  } else if (second.temperature) {
    delete merged.color;
  }
  return merged;
}

/** The state after a change, if all of it is supported. */
export function applyChange(state: HueState, change: HueStateChange): HueState {
  if (change.on === false) {
    return { ...state, on: false };
  }
  const next: HueState = { ...state, ...change, on: true };
  if (change.color) {
    delete next.temperature;
  } else if (change.temperature) {
    delete next.color;
  }
  return next;
}

/**
 * The state of one light, room or zone, and changes to it.
 *
 * A change shows at once. One request is made at a time, and changes made
 * meanwhile are merged into the next, so a slider can be dragged freely and
 * its last position always wins.
 */
export class HueTargetStore {
  private loadError?: Error;
  private changeError?: Error;
  private sending?: HueStateChange;
  private queued?: HueStateChange;
  private busy = false;
  private loading = false;
  private stale = false;
  private stopped = false;

  constructor(
    private readonly api: Pick<HueApi, 'getResource' | 'changeState'>,
    private readonly target: HueTargetRef,
    private readonly onUpdate: (snapshot: HueTargetSnapshot) => void,
    private resource?: HueResourceWithState,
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
      let resource: HueResourceWithState | undefined;
      let error: Error | undefined;
      try {
        resource = await this.api.getResource(this.target);
      } catch (e) {
        error = e as Error;
      }
      if (this.busy) {
        // This may be from before the change, so get it again after.
        this.stale = true;
      } else if (!this.stale) {
        this.resource = resource;
        this.loadError = error;
        this.update();
      }
    }
    this.loading = false;
  }

  async change(change: HueStateChange): Promise<void> {
    this.queued = mergeChanges(this.queued, change);
    this.changeError = undefined;
    this.update();
    if (this.busy) {
      return;
    }
    this.busy = true;
    while (this.queued) {
      this.sending = this.queued;
      this.queued = undefined;
      try {
        this.resource = await this.api.changeState(this.target, this.sending);
        this.loadError = undefined;
      } catch (error) {
        this.changeError = error as Error;
        this.queued = undefined;
        this.stale = true;
      }
      this.sending = undefined;
      this.update();
      if (this.queued) {
        await new Promise(resolve => setTimeout(resolve, CHANGE_INTERVAL_MS));
      }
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
    let resource = this.resource;
    for (const change of [this.sending, this.queued]) {
      if (change && resource?.state) {
        resource = { ...resource, state: applyChange(resource.state, change) };
      }
    }
    this.onUpdate({
      resource,
      loadError: this.loadError,
      changeError: this.changeError,
    });
  }
}
