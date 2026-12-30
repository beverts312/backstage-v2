import { LoggerService } from '@backstage/backend-plugin-api';
import { durationToMilliseconds } from '@backstage/types';
import {
  MEASURES,
  SensorReadings,
  SensorState,
  isStale,
} from '@beverts312/backstage-plugin-sensors-common';
import {
  SensorProvider,
  SensorStates,
} from '@beverts312/backstage-plugin-sensors-node';

const DEFAULT_INTERVAL_MS = 60_000;
const MIN_INTERVAL_MS = 1_000;
const MAX_INTERVAL_MS = 24 * 60 * 60_000;
const DEFAULT_TIMEOUT_MS = 30_000;

/** How often to poll a provider, or an error if that makes no sense. */
export function pollIntervalOf({ id, pollInterval }: SensorProvider): number {
  const ms = pollInterval
    ? durationToMilliseconds(pollInterval)
    : DEFAULT_INTERVAL_MS;
  if (!(ms >= MIN_INTERVAL_MS && ms <= MAX_INTERVAL_MS)) {
    throw new TypeError(
      `pollInterval of the sensor provider '${id}' must be from 1 second to 1 day`,
    );
  }
  return ms;
}

/** The readings without their `observedAt`, to see if they differ. */
const valuesOf = (readings: SensorReadings) =>
  JSON.stringify([
    readings.temperature?.value,
    readings.humidity?.value,
    readings.light?.value,
    readings.motion?.detected,
    readings.motion?.lastDetectedAt,
    readings.contact?.open,
    readings.contact?.lastChangedAt,
    readings.leak?.detected,
    readings.leak?.lastDetectedAt,
  ]);

/**
 * Keeps the latest state of one provider's sensors, by polling and by what it
 * pushes. Whatever the provider does wrong stays in here.
 */
export class ProviderReader {
  private readonly intervalMs: number;
  private states = new Map<string, SensorState>();
  /** Whether `states` has every sensor: the provider answered once. */
  private complete = false;
  /** What was pushed while a poll was running, so is newer than its answer. */
  private pushed = new Set<string>();
  private failing = false;
  private stopped = false;
  private timer?: NodeJS.Timeout;
  private unsubscribe?: () => void;

  constructor(
    private readonly provider: SensorProvider,
    private readonly options: {
      logger: LoggerService;
      staleAfterMs: number;
      /** Gets the provider's own IDs of what is different. */
      onChange: (ids: string[]) => void;
      timeoutMs?: number;
    },
  ) {
    this.intervalMs = pollIntervalOf(provider);
  }

  start() {
    const { id } = this.provider;
    try {
      // First, so that nothing is missed.
      this.unsubscribe = this.provider.subscribe?.(changed => {
        try {
          this.push(changed);
        } catch (error) {
          this.options.logger.warn(
            `The sensor provider '${id}' pushed something wrong`,
            error as Error,
          );
        }
      });
    } catch (error) {
      this.options.logger.warn(
        `The sensor provider '${id}' can't push, so is only polled`,
        error as Error,
      );
    }
    void this.poll();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    try {
      this.unsubscribe?.();
    } catch (error) {
      this.options.logger.warn(
        `Could not stop the sensor provider '${this.provider.id}'`,
        error as Error,
      );
    }
  }

  /** The state of a sensor, or undefined if the provider has no such sensor. */
  get(id: string): SensorState | undefined {
    const state = this.states.get(id);
    if (state || this.complete) {
      return state;
    }
    // It isn't known yet whether the provider has it.
    return { reachable: false, readings: {} };
  }

  private async poll() {
    const { logger } = this.options;
    const { id } = this.provider;
    const startedAt = Date.now();
    this.pushed.clear();
    try {
      const states = copy(await this.ask());
      if (this.stopped) {
        return;
      }
      for (const sensorId of this.pushed) {
        const state = this.states.get(sensorId);
        if (state) {
          states.set(sensorId, state);
        }
      }
      this.complete = true;
      this.update(states);
      if (this.failing) {
        logger.info(`The sensor provider '${id}' works again`);
      }
      this.failing = false;
    } catch (error) {
      if (this.stopped) {
        return;
      }
      if (!this.failing) {
        // Once, and not for every poll until it works again.
        logger.warn(
          `The sensor provider '${id}' failed, so its sensors are unreachable`,
          error as Error,
        );
      }
      this.failing = true;
      this.setUnreachable();
    }
    this.timer = setTimeout(
      () => void this.poll(),
      Math.max(0, startedAt + this.intervalMs - Date.now()),
    );
  }

  /** Asks the provider, but doesn't wait forever. */
  private async ask(): Promise<SensorStates> {
    const { timeoutMs = DEFAULT_TIMEOUT_MS } = this.options;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`No answer in ${timeoutMs / 1000} seconds`)),
        timeoutMs,
      );
    });
    try {
      return await Promise.race([this.provider.getStates(), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private push(changed: SensorStates) {
    if (this.stopped) {
      return;
    }
    const copied = copy(changed);
    copied.forEach((_, id) => this.pushed.add(id));
    this.update(new Map([...this.states, ...copied]));
  }

  private setUnreachable() {
    this.update(
      new Map(
        [...this.states].map(([id, state]) => [
          id,
          this.pushed.has(id) ? state : { ...state, reachable: false },
        ]),
      ),
    );
  }

  private update(states: Map<string, SensorState>) {
    const previous = this.states;
    this.states = states;
    const ids = new Set([...previous.keys(), ...states.keys()]);
    const changed = [...ids].filter(id =>
      this.differs(previous.get(id), states.get(id)),
    );
    if (changed.length) {
      this.options.onChange(changed);
    }
  }

  /**
   * Whether anyone would see the difference. Not if a reading was only confirmed,
   * as most are by every poll, unless it was stale until then.
   */
  private differs(a?: SensorState, b?: SensorState): boolean {
    if (!a || !b) {
      return a !== b;
    }
    const isFreshAgain = MEASURES.some(measure => {
      const [before, after] = [a.readings[measure], b.readings[measure]];
      return (
        before &&
        after &&
        isStale(before, this.options) !== isStale(after, this.options)
      );
    });
    return (
      isFreshAgain ||
      a.reachable !== b.reachable ||
      valuesOf(a.readings) !== valuesOf(b.readings)
    );
  }
}

/** So that a provider that keeps changing its own objects changes none here. */
function copy(states: SensorStates): Map<string, SensorState> {
  return new Map(
    [...states].map(([id, { reachable, readings }]) => [
      id,
      { reachable, readings: structuredClone(readings) },
    ]),
  );
}
