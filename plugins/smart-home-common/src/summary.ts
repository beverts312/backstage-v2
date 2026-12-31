import {
  ContactReading,
  LeakReading,
  MotionReading,
  NumericReading,
  SensorReadings,
} from './sensor';

/** @public */
export interface FreshnessOptions {
  /** How old a reading may be, in milliseconds, before it is stale. */
  staleAfterMs: number;
  /** In milliseconds since 1970. The current time by default. */
  now?: number;
}

/**
 * Whether a reading is too old to say how things are now. One with a time that
 * can't be read is.
 *
 * @public
 */
export function isStale(
  reading: { observedAt: string },
  options: FreshnessOptions,
): boolean {
  const { staleAfterMs, now = Date.now() } = options;
  // Not the other way round, which would be false for an invalid time.
  return !(now - Date.parse(reading.observedAt) <= staleAfterMs);
}

/** How many readings a summary is from. @public */
export interface SummaryCounts {
  /** Those that aren't stale, so are in the summary. */
  count: number;
  /** Those left out as they are stale. */
  staleCount: number;
}

/** @public */
export interface NumericSummary extends SummaryCounts {
  /** The mean. Without it, every reading is stale. */
  value?: number;
}

/** @public */
export interface MotionSummary extends SummaryCounts {
  /** Whether any sensor detects motion. Without it, every reading is stale. */
  detected?: boolean;
  /** The latest time that any of them did, if known. */
  lastDetectedAt?: string;
}

/** @public */
export interface ContactSummary extends SummaryCounts {
  /** Whether anything is open. Without it, every reading is stale. */
  open?: boolean;
  /** How many of `count` are open. Without it, every reading is stale. */
  openCount?: number;
}

/** @public */
export interface LeakSummary extends SummaryCounts {
  /** Whether any sensor detects a leak. Without it, every reading is stale. */
  detected?: boolean;
  /** The latest time that any of them did, if known. */
  lastDetectedAt?: string;
}

/**
 * What the sensors in a room say together. A measure that none of them has a
 * reading of is left out.
 *
 * @public
 */
export interface RoomSummary {
  temperature?: NumericSummary;
  humidity?: NumericSummary;
  light?: NumericSummary;
  motion?: MotionSummary;
  contact?: ContactSummary;
  leak?: LeakSummary;
}

/**
 * Summarizes the sensors in a room, so that every view says the same of it.
 * Stale readings are only counted. Whether a sensor can be reached doesn't
 * matter, as its last reading is right until it is stale.
 *
 * @public
 */
export function summarizeRoom(
  sensors: { readings: SensorReadings }[],
  options: FreshnessOptions,
): RoomSummary {
  // The same for each reading.
  const freshness = { now: Date.now(), ...options };

  const split = <T extends { observedAt: string }>(
    readings: (T | undefined)[],
  ) => {
    const known = readings.filter((r): r is T => r !== undefined);
    const fresh = known.filter(reading => !isStale(reading, freshness));
    return {
      isKnown: known.length > 0,
      fresh,
      counts: {
        count: fresh.length,
        staleCount: known.length - fresh.length,
      },
    };
  };
  const summarizeNumeric = (
    readings: (NumericReading | undefined)[],
  ): NumericSummary | undefined => {
    const { isKnown, fresh, counts } = split(readings);
    if (!isKnown) {
      return undefined;
    }
    const sum = fresh.reduce((total, { value }) => total + value, 0);
    return fresh.length ? { ...counts, value: sum / fresh.length } : counts;
  };
  const summarizeDetected = (
    readings: (MotionReading | LeakReading | undefined)[],
  ): MotionSummary | LeakSummary | undefined => {
    const { isKnown, fresh, counts } = split(readings);
    if (!isKnown) {
      return undefined;
    }
    if (!fresh.length) {
      return counts;
    }
    const [lastDetectedAt] = fresh
      .flatMap(reading => reading.lastDetectedAt ?? [])
      .sort((a, b) => Date.parse(b) - Date.parse(a));
    return {
      ...counts,
      detected: fresh.some(({ detected }) => detected),
      ...(lastDetectedAt && { lastDetectedAt }),
    };
  };
  const summarizeContact = (
    readings: (ContactReading | undefined)[],
  ): ContactSummary | undefined => {
    const { isKnown, fresh, counts } = split(readings);
    if (!isKnown) {
      return undefined;
    }
    const openCount = fresh.filter(({ open }) => open).length;
    return fresh.length
      ? { ...counts, open: openCount > 0, openCount }
      : counts;
  };

  const summary: RoomSummary = {
    temperature: summarizeNumeric(sensors.map(s => s.readings.temperature)),
    humidity: summarizeNumeric(sensors.map(s => s.readings.humidity)),
    light: summarizeNumeric(sensors.map(s => s.readings.light)),
    motion: summarizeDetected(sensors.map(s => s.readings.motion)),
    contact: summarizeContact(sensors.map(s => s.readings.contact)),
    leak: summarizeDetected(sensors.map(s => s.readings.leak)),
  };
  return Object.fromEntries(
    Object.entries(summary).filter(([, value]) => value !== undefined),
  );
}
