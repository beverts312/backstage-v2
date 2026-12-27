import { isDeepStrictEqual } from 'util';
import { InputError } from '@backstage/errors';
import {
  GoveeLight,
  GoveeState,
  GoveeStateChange,
} from '@beverts312/backstage-plugin-govee-common';
import {
  applyLightStateChange,
  mergeLightStateChanges,
  normalizeLightStateChange,
} from '@beverts312/backstage-plugin-lights-common';
import { ApiDevice, CloudApi } from './CloudApi';
import { toCommands, toLight, toPossible, toState } from './mapping';
import { TokenBucket } from './TokenBucket';

interface Waiter {
  resolve(): void;
  reject(error: unknown): void;
}

/** One light: what is known of its state, and the changes to send to it. */
export class CloudLight {
  private device: ApiDevice;
  private state?: GoveeState;
  private expiresAt = -Infinity;
  private loading?: Promise<GoveeState>;
  /** Goes up with each change, so that an older state can be told apart. */
  private revision = 0;
  private waiting?: { change: GoveeStateChange; waiters: Waiter[] };
  private sending = false;

  constructor(
    device: ApiDevice,
    private readonly options: {
      api: CloudApi;
      /** Resolves when a command may be sent to this light. */
      bucket: TokenBucket;
      accountBucket: TokenBucket;
      /** How long a state is kept. */
      stateMs: () => number;
      /** Called when the state is not what it was. */
      onChange: () => void;
    },
  ) {
    this.device = device;
  }

  get light(): GoveeLight {
    return toLight(this.device);
  }

  /** For when the light has another name, for example. */
  update(device: ApiDevice) {
    this.device = device;
  }

  /** Asks Govee only if what is known is too old. */
  async getState(): Promise<GoveeState> {
    if (this.state && performance.now() < this.expiresAt) {
      return this.state;
    }
    this.loading ??= this.load().finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  async setState(input: GoveeStateChange): Promise<GoveeState> {
    const { light } = this;
    const change = normalizeLightStateChange(input);
    for (const key of ['brightness', 'color', 'temperature'] as const) {
      if (change[key] !== undefined && !light.capabilities[key]) {
        throw new InputError(`Govee ${light.name} does not support ${key}`);
      }
    }
    // The answer to a command has no state, so know what it changes.
    const before = await this.getState();
    await new Promise<void>((resolve, reject) => {
      this.waiting = {
        change: mergeLightStateChanges(this.waiting?.change, change),
        waiters: [...(this.waiting?.waiters ?? []), { resolve, reject }],
      };
      void this.sendWaiting(before);
    });
    return this.getState();
  }

  private async load(): Promise<GoveeState> {
    const { revision, device } = this;
    const state = toState(device, await this.options.api.getState(device));
    if (revision !== this.revision) {
      // It can be from before the change.
      return this.state ?? state;
    }
    this.know(state);
    return state;
  }

  /** Sends one change at a time. Those made meanwhile become the next one. */
  private async sendWaiting(before: GoveeState) {
    if (this.sending) {
      return;
    }
    this.sending = true;
    while (this.waiting) {
      const { change, waiters } = this.waiting;
      this.waiting = undefined;
      const possible = toPossible(change, this.light);
      const current = this.state ?? before;
      try {
        for (const command of toCommands(this.device, possible, current.on)) {
          await this.options.bucket.take();
          await this.options.accountBucket.take();
          await this.options.api.control(this.device, command);
        }
        this.revision++;
        // Govee takes a few seconds to know the new state, so don't ask.
        this.know(applyLightStateChange(this.state ?? current, possible));
        waiters.forEach(({ resolve }) => resolve());
      } catch (error) {
        // Part of it can have worked.
        this.revision++;
        this.expiresAt = -Infinity;
        waiters.forEach(({ reject }) => reject(error));
      }
    }
    this.sending = false;
  }

  private know(state: GoveeState) {
    const previous = this.state;
    this.state = state;
    this.expiresAt = performance.now() + this.options.stateMs();
    if (previous && !isDeepStrictEqual(previous, state)) {
      this.options.onChange();
    }
  }
}
