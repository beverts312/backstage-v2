import { isDeepStrictEqual } from 'util';
import {
  mergeThermostatChanges,
  normalizeThermostatChange,
  ThermostatCapabilities,
  ThermostatChange,
} from '@beverts312/backstage-plugin-smart-home-common';
import { ApiDevice, ApiTraits, deviceIdOf } from './google';
import { GoogleClient } from './GoogleClient';
import { toState, toThermostat } from './mapping';
import { planChange } from './plan';
import { WindowLimiter } from './WindowLimiter';
import { NestState, NestThermostat } from './types';

interface Waiter {
  resolve(): void;
  reject(error: unknown): void;
}

/** One thermostat: what is known of it, and the changes to send to it. */
export class Thermostat {
  /** Goes up with each change, so that an older reading can be told apart. */
  revision = 0;
  private readonly traits = new Map<
    string,
    { value: ApiTraits[string]; at: number }
  >();
  private room?: string;
  private confirmedAt?: number;
  private sending?: ThermostatChange;
  private waiting?: { change: ThermostatChange; waiters: Waiter[] };
  /** What listeners were last told about. */
  private known: { thermostat: NestThermostat; state: NestState };

  constructor(
    private readonly name: string,
    device: ApiDevice,
    at: number,
    private readonly options: {
      client: GoogleClient;
      limits: ThermostatCapabilities['limits'];
      limiter: WindowLimiter;
      accountLimiter: WindowLimiter;
      /** Called when something is not what it was. */
      onChange: (what: { state: boolean; thermostat: boolean }) => void;
      /** Called when what is known may be wrong. */
      onUncertain: (failed: boolean) => void;
    },
  ) {
    this.read(device, at);
    this.known = { thermostat: this.thermostat, state: this.state };
  }

  get thermostat(): NestThermostat {
    return {
      ...toThermostat(deviceIdOf(this.name), this.toTraits(), this.room),
      limits: this.options.limits,
    };
  }

  get state(): NestState {
    return toState(this.toTraits());
  }

  /** When what it reports was last known to be right. */
  get observedAt(): string | undefined {
    return this.confirmedAt === undefined
      ? undefined
      : new Date(this.confirmedAt).toISOString();
  }

  /** Nothing is known to be right while it is offline. */
  confirm(at: number) {
    if (this.state.reachable) {
      this.confirmedAt = Math.max(this.confirmedAt ?? at, at);
    }
  }

  /** Takes over a full reading. Doesn't tell listeners; see `publish`. */
  read(device: ApiDevice, at: number) {
    this.room = device.parentRelations?.[0]?.displayName?.trim() || undefined;
    const traits = device.traits ?? {};
    for (const [name, { at: knownAt }] of this.traits) {
      if (!traits[name] && knownAt <= at) {
        this.traits.delete(name);
      }
    }
    this.apply(traits, at);
    this.confirm(at);
  }

  /** Events can come late, and only have some traits. */
  apply(traits: ApiTraits, at: number) {
    for (const [name, value] of Object.entries(traits)) {
      const known = this.traits.get(name);
      if (!known || known.at <= at) {
        this.traits.set(name, { value, at });
      }
    }
  }

  /** Tells listeners if something is different. */
  publish() {
    const { thermostat, state } = this;
    const what = {
      state: !isDeepStrictEqual(state, this.known.state),
      thermostat: !isDeepStrictEqual(thermostat, this.known.thermostat),
    };
    this.known = { thermostat, state };
    if (what.state || what.thermostat) {
      this.options.onChange(what);
    }
  }

  async setState(input: ThermostatChange): Promise<NestState> {
    const change = mergeThermostatChanges(
      this.waiting?.change,
      normalizeThermostatChange(input),
    );
    // Only this caller should get the error if it is not possible.
    this.plan(mergeThermostatChanges(this.sending, change));
    await new Promise<void>((resolve, reject) => {
      this.waiting = {
        change,
        waiters: [...(this.waiting?.waiters ?? []), { resolve, reject }],
      };
      void this.sendWaiting();
    });
    return this.state;
  }

  /** Sends one change at a time. Those made meanwhile become the next one. */
  private async sendWaiting() {
    if (this.sending) {
      return;
    }
    while (this.waiting) {
      let waiters = this.waiting.waiters;
      this.sending = {};
      let started = false;
      try {
        // Until it can be sent, others can still be merged with it.
        let count = 0;
        let needed = this.plan(this.waiting.change).length;
        while (needed > count) {
          await this.options.limiter.take(needed - count);
          await this.options.accountLimiter.take(needed - count);
          count = needed;
          needed = this.plan(this.waiting.change).length;
        }
        const { change } = this.waiting;
        waiters = this.waiting.waiters;
        this.waiting = undefined;
        this.sending = change;
        for (const { result, ...command } of this.plan(change)) {
          started = true;
          const at = await this.options.client.execute(this.name, command);
          this.revision++;
          this.applyResult(result, at);
        }
        waiters.forEach(({ resolve }) => resolve());
      } catch (error) {
        if (!started) {
          waiters = this.waiting?.waiters ?? waiters;
          this.waiting = undefined;
        } else {
          // It can have worked, or part of it.
          this.revision++;
          this.options.onUncertain(true);
        }
        waiters.forEach(({ reject }) => reject(error));
      }
      this.sending = undefined;
    }
  }

  /** Google's own event can take a while, so show the change already. */
  private applyResult(result: ApiTraits, at: number) {
    for (const [name, value] of Object.entries(result)) {
      if (value) {
        this.apply({ [name]: value }, at);
      } else {
        this.traits.delete(name);
        this.options.onUncertain(false);
      }
    }
    this.publish();
  }

  private plan(change: ThermostatChange) {
    return planChange(
      change,
      this.thermostat,
      this.toTraits(),
      this.options.limits,
    );
  }

  private toTraits(): ApiTraits {
    return Object.fromEntries(
      [...this.traits].map(([name, { value }]) => [name, value]),
    );
  }
}
