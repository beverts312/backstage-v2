import {
  NumericReading,
  SensorReadings,
  SensorState,
} from '@beverts312/backstage-plugin-sensors-common';
import { SensorProvider, SensorStates } from '../types';
import { FAKE_SENSORS, FakeSensor } from './fixtures';

/** What to change about a fake sensor. @public */
export type FakeSensorValues = Omit<FakeSensor, 'ageMs'>;

/** @public */
export interface FakeSensorProviderOptions {
  /** `fake` by default. */
  id?: string;
  /** By the provider's own ID of each. `FAKE_SENSORS` by default. */
  sensors?: Record<string, FakeSensor>;
  /**
   * Makes the readings drift this often, so that there is something to see. Doors
   * and leaks stay as they are, and so does a sensor that can't be reached, is
   * stale, or was set by hand.
   */
  driftEveryMs?: number;
}

interface Sensor {
  /** What it was given. Drifting goes around these. */
  values: FakeSensorValues;
  /** What it measures now. */
  current: FakeSensorValues;
  motionAt?: string;
  leakAt?: string;
  /** When it was last opened or closed. */
  contactAt?: string;
  /** When it last measured something, if it stopped doing so. */
  stoppedAt?: string;
  drifts: boolean;
}

/** How far each reading drifts, to either side. */
const DRIFT = { temperature: 1.5, humidity: 4, light: 120 };
const NUMERIC = ['temperature', 'humidity', 'light'] as const;
const DRIFTING = [...NUMERIC, 'motion'] as const;

/**
 * Sensors without a vendor. It pushes every change, and is polled as well. Each
 * instance has its own sensors, so tests can run in parallel.
 *
 * There is no config or backend module for it, so that it can only be used by
 * code that asks for it. Never do that in a real backend.
 *
 * @public
 */
export class FakeSensorProvider implements SensorProvider {
  readonly id: string;
  readonly pollInterval = { seconds: 10 };
  private readonly sensors: Map<string, Sensor>;
  private readonly driftEveryMs?: number;
  private readonly listeners = new Set<(changed: SensorStates) => void>();
  private timer?: NodeJS.Timeout;
  private steps = 0;

  constructor(options: FakeSensorProviderOptions = {}) {
    const { id = 'fake', sensors = FAKE_SENSORS, driftEveryMs } = options;
    this.id = id;
    this.driftEveryMs = driftEveryMs;
    this.sensors = new Map(
      Object.entries(sensors).map(([sensorId, { ageMs, ...values }]) => {
        const at = new Date(Date.now() - (ageMs ?? 0)).toISOString();
        return [
          sensorId,
          {
            values,
            current: values,
            drifts:
              ageMs === undefined &&
              values.reachable !== false &&
              DRIFTING.some(measure => values[measure] !== undefined),
            ...(values.motion && { motionAt: at }),
            ...(values.leak && { leakAt: at }),
            ...((ageMs !== undefined || values.reachable === false) && {
              stoppedAt: at,
            }),
          },
        ];
      }),
    );
  }

  async getStates(): Promise<SensorStates> {
    return this.statesOf([...this.sensors.keys()]);
  }

  subscribe(onChange: (changed: SensorStates) => void): () => void {
    this.listeners.add(onChange);
    if (this.driftEveryMs && !this.timer) {
      this.timer = setInterval(() => this.drift(), this.driftEveryMs);
      this.timer.unref();
    }
    return () => {
      this.listeners.delete(onChange);
      if (!this.listeners.size) {
        clearInterval(this.timer);
        this.timer = undefined;
      }
    };
  }

  /**
   * Changes what a sensor measures, or whether it can be reached, and pushes it.
   * What is left out stays as it is. From then on, it no longer drifts. New values
   * make a stale sensor fresh again.
   */
  set(id: string, values: FakeSensorValues) {
    const sensor = this.sensors.get(id);
    if (!sensor) {
      throw new Error(`There is no fake sensor '${id}'`);
    }
    const now = new Date().toISOString();
    if (sensor.current.motion || values.motion) {
      // Also at its end, as there was motion until now.
      sensor.motionAt = now;
    }
    if (sensor.current.leak || values.leak) {
      sensor.leakAt = now;
    }
    if (
      values.contact !== undefined &&
      values.contact !== sensor.current.contact
    ) {
      sensor.contactAt = now;
    }
    sensor.current = { ...sensor.current, ...values };
    sensor.values = sensor.current;
    sensor.drifts = false;
    if (sensor.current.reachable === false) {
      sensor.stoppedAt ??= now;
    } else {
      sensor.stoppedAt = undefined;
    }
    this.push([id]);
  }

  /** Does one step of drifting, as `driftEveryMs` does by itself. */
  drift() {
    this.steps++;
    const drifting = [...this.sensors].filter(([, { drifts }]) => drifts);
    drifting.forEach(([, sensor], i) => {
      const { values } = sensor;
      const current = { ...values };
      for (const measure of NUMERIC) {
        const middle = values[measure];
        if (middle !== undefined) {
          // Each at another point, so that they don't all move together.
          const offset = DRIFT[measure] * Math.sin(this.steps / 5 + i);
          current[measure] = Math.max(
            0,
            Math.round((middle + offset) * 10) / 10,
          );
        }
      }
      if (values.motion !== undefined) {
        current.motion = (this.steps + 2 * i) % 6 < 2;
        if (current.motion || sensor.current.motion) {
          sensor.motionAt = new Date().toISOString();
        }
      }
      sensor.current = current;
    });
    this.push(drifting.map(([id]) => id));
  }

  private push(ids: string[]) {
    const changed = this.statesOf(ids);
    this.listeners.forEach(listener => listener(changed));
  }

  private statesOf(ids: string[]): Map<string, SensorState> {
    return new Map(ids.map(id => [id, toState(this.sensors.get(id)!)]));
  }
}

function toState(sensor: Sensor): SensorState {
  const { current, motionAt, leakAt, contactAt, stoppedAt } = sensor;
  const observedAt = stoppedAt ?? new Date().toISOString();
  const numeric = (value?: number): NumericReading | undefined =>
    value === undefined ? undefined : { value, observedAt };
  const detection = (detected?: boolean, lastDetectedAt?: string) =>
    detected === undefined
      ? undefined
      : {
          detected,
          ...(lastDetectedAt && { lastDetectedAt }),
          observedAt,
        };
  const readings: SensorReadings = {
    temperature: numeric(current.temperature),
    humidity: numeric(current.humidity),
    light: numeric(current.light),
    motion: detection(current.motion, motionAt),
    contact:
      current.contact === undefined
        ? undefined
        : {
            open: current.contact,
            ...(contactAt && { lastChangedAt: contactAt }),
            observedAt,
          },
    leak: detection(current.leak, leakAt),
  };
  return {
    reachable: current.reachable ?? true,
    readings: Object.fromEntries(
      Object.entries(readings).filter(([, reading]) => reading),
    ),
  };
}
