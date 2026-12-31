import { LoggerService } from '@backstage/backend-plugin-api';
import { durationToMilliseconds } from '@backstage/types';
import {
  isStale,
  MEASURES,
  SensorReadings,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceProvider,
  DeviceReadings,
  DeviceReadingsSource,
} from '@beverts312/backstage-plugin-smart-home-node';
import { withTimeout } from './withTimeout';

const DEFAULT_INTERVAL_MS = 60_000;
const MIN_INTERVAL_MS = 1_000;
const MAX_INTERVAL_MS = 24 * 60 * 60_000;
const TIMEOUT_MS = 30_000;

type Readings = ReadonlyMap<string, DeviceReadings>;

/** How often to poll a provider, or an error if that makes no sense. */
export function pollIntervalOf({
  id,
  readings,
}: Pick<DeviceProvider, 'id' | 'readings'>): number {
  const ms = readings?.pollInterval
    ? durationToMilliseconds(readings.pollInterval)
    : DEFAULT_INTERVAL_MS;
  if (!(ms >= MIN_INTERVAL_MS && ms <= MAX_INTERVAL_MS)) {
    throw new TypeError(
      `pollInterval of the device provider '${id}' must be from 1 second to 1 day`,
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
 * Whether anyone would see the difference. Not if a reading was only confirmed, as most
 * are by every poll, unless it was stale until then.
 */
function differs(
  a: DeviceReadings | undefined,
  b: DeviceReadings | undefined,
  staleAfterMs: number,
): boolean {
  if (!a || !b) {
    return a !== b;
  }
  const isFreshAgain = MEASURES.some(measure => {
    const [before, after] = [a.readings[measure], b.readings[measure]];
    return (
      before &&
      after &&
      isStale(before, { staleAfterMs }) !== isStale(after, { staleAfterMs })
    );
  });
  return (
    isFreshAgain ||
    a.reachable !== b.reachable ||
    valuesOf(a.readings) !== valuesOf(b.readings)
  );
}

/** So that a provider that keeps changing its own objects changes none here. */
const copy = (all: Readings) =>
  new Map(
    [...all].map(([id, { reachable, readings }]) => [
      id,
      { reachable, readings: structuredClone(readings) },
    ]),
  );

/**
 * Keeps the latest readings of one provider, by polling and by what it pushes. How many
 * people look makes no difference to the vendor.
 */
export class ReadingsPoller {
  private readonly intervalMs: number;
  private known = new Map<string, DeviceReadings>();
  /** Whether `known` has every device: the provider answered once. */
  private isComplete = false;
  /** What was pushed while a poll was running, so is newer than its answer. */
  private readonly pushed = new Set<string>();
  private isFailing = false;
  private isStopped = false;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly options: {
      id: string;
      source: DeviceReadingsSource;
      logger: LoggerService;
      staleAfterMs: number;
      /** Gets the provider's own IDs of what is different. */
      onChange: (deviceIds: string[]) => void;
    },
  ) {
    this.intervalMs = pollIntervalOf({
      id: options.id,
      readings: options.source,
    });
  }

  start() {
    void this.poll();
  }

  stop() {
    this.isStopped = true;
    clearTimeout(this.timer);
  }

  /** Nothing for a device that the provider doesn't know. */
  get(deviceId: string): DeviceReadings | undefined {
    const found = this.known.get(deviceId);
    if (found || this.isComplete) {
      return found;
    }
    // It isn't known yet whether the provider has it.
    return { reachable: false, readings: {} };
  }

  push(changed: Readings) {
    if (this.isStopped) {
      return;
    }
    const copied = copy(changed);
    copied.forEach((_, id) => this.pushed.add(id));
    this.update(new Map([...this.known, ...copied]));
  }

  private async poll() {
    const { id, logger, source } = this.options;
    const startedAt = Date.now();
    this.pushed.clear();
    try {
      const all = copy(
        await withTimeout(() => source.getKnownReadings(), TIMEOUT_MS),
      );
      if (this.isStopped) {
        return;
      }
      for (const deviceId of this.pushed) {
        const newer = this.known.get(deviceId);
        if (newer) {
          all.set(deviceId, newer);
        }
      }
      this.isComplete = true;
      this.update(all);
      if (this.isFailing) {
        logger.info(`The sensors of '${id}' work again`);
      }
      this.isFailing = false;
    } catch (error) {
      if (this.isStopped) {
        return;
      }
      if (!this.isFailing) {
        // Once, and not for every poll until it works again.
        logger.warn(`Could not read the sensors of '${id}'`, error as Error);
      }
      this.isFailing = true;
      this.setUnreachable();
    }
    this.timer = setTimeout(
      () => void this.poll(),
      Math.max(0, startedAt + this.intervalMs - Date.now()),
    );
  }

  private setUnreachable() {
    this.update(
      new Map(
        [...this.known].map(([id, item]) => [
          id,
          this.pushed.has(id) ? item : { ...item, reachable: false },
        ]),
      ),
    );
  }

  private update(next: Map<string, DeviceReadings>) {
    const previous = this.known;
    this.known = next;
    const changed = [...new Set([...previous.keys(), ...next.keys()])].filter(
      id => differs(previous.get(id), next.get(id), this.options.staleAfterMs),
    );
    if (changed.length) {
      this.options.onChange(changed);
    }
  }
}
