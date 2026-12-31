import { PlanScale, PlanTone } from '@beverts312/backstage-plugin-places-react';
import {
  formatReading,
  Measure,
  isStale,
  NumericMeasure,
  SensorReadings,
  summarizeRoom,
  TemperatureUnit,
} from '@beverts312/backstage-plugin-smart-home-common';
import { ago } from '@beverts312/backstage-plugin-smart-home-react';
import { isNumeric } from './measures';

/** What a device measures, and whether it can be reached. */
export interface SensorState {
  reachable: boolean;
  readings: SensorReadings;
  /** What it should measure. One that has no reading yet is unknown. */
  measures?: string[];
}

/** For how long there was motion recently. */
const RECENT_MS = 15 * 60_000;

/**
 * Where values are on the color scale of their measure, by some of them. It is
 * the same on every floor and day, so a color always means the same. The usual
 * values indoors take up most of it, so that rooms still differ, and the rest
 * fits what it is like outdoors.
 */
const STOPS: Record<NumericMeasure, [value: number, level: number][]> = {
  temperature: [
    [-20, 0],
    [10, 0.15],
    [21, 0.5],
    [30, 0.85],
    [45, 1],
  ],
  humidity: [
    [0, 0],
    [30, 0.2],
    [50, 0.5],
    [70, 0.8],
    [100, 1],
  ],
  light: [
    [0, 0],
    [10, 0.15],
    [50, 0.3],
    [300, 0.5],
    [1_000, 0.7],
    [10_000, 0.85],
    [100_000, 1],
  ],
};

/** How far along the scale of its measure a value is, from 0 to 1. */
export function levelOf(measure: NumericMeasure, value: number): number {
  const stops = STOPS[measure];
  const i = stops.findIndex(([at]) => value <= at);
  if (i === 0) {
    return 0;
  }
  if (i < 0) {
    return 1;
  }
  const [[fromValue, from], [toValue, to]] = [stops[i - 1], stops[i]];
  return from + ((value - fromValue) / (toValue - fromValue)) * (to - from);
}

export function scaleOf(
  measure: NumericMeasure,
  temperatureUnit: TemperatureUnit,
): PlanScale {
  const stops = STOPS[measure];
  const format = (value: number) =>
    formatReading(measure, value, { temperatureUnit });
  return {
    colors: measure === 'temperature' ? 'diverging' : 'sequential',
    from: format(stops[0][0]),
    middle: format(stops.find(([, level]) => level === 0.5)![0]),
    to: format(stops[stops.length - 1][0]),
  };
}

/** What the tones of a description mean. */
export function tonesOf(measure: Measure): Partial<Record<PlanTone, string>> {
  const neutral = 'Stale or unknown';
  switch (measure) {
    case 'motion':
      return {
        warning: 'Motion now',
        info: `In the last ${RECENT_MS / 60_000} minutes`,
        success: 'No motion',
        neutral,
      };
    case 'contact':
      return { warning: 'Open', success: 'Closed', neutral };
    case 'leak':
      return { danger: 'Leak now', success: 'Dry', neutral };
    default:
      return { neutral };
  }
}

export interface Description {
  /** In a word or so, such as `21.5 °C` or `stale`. */
  value: string;
  /** The same, so that it makes sense by itself, and what else to know. */
  text: string;
  tone?: PlanTone;
  /** Unless there is a tone. */
  level?: number;
}

/**
 * What some sensors say together of one measure, or one of them by itself.
 * `undefined` if none measures it.
 */
export function describeSensors(
  measure: Measure,
  sensors: SensorState[],
  options: {
    staleAfterMs: number;
    temperatureUnit: TemperatureUnit;
    /** Whether the measure is named beside it, so doesn't have to be in it. */
    isLabelled?: boolean;
    now?: number;
  },
): Description | undefined {
  const {
    staleAfterMs,
    temperatureUnit,
    isLabelled = false,
    now = Date.now(),
  } = options;
  const relevant = sensors.filter(({ readings }) => readings[measure]);
  const summary = summarizeRoom(relevant, { staleAfterMs, now });
  const counts = summary[measure];
  const unknownCount = sensors.filter(
    ({ measures, readings }) =>
      !readings[measure] && measures?.includes(measure),
  ).length;
  if (!counts) {
    return unknownCount
      ? { value: 'unknown', text: 'unknown, no reading yet', tone: 'neutral' }
      : undefined;
  }
  const [latest] = relevant
    .map(({ readings }) => readings[measure]!)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
  const observed = ago(latest.observedAt, now);
  const format = (value: number) =>
    formatReading(measure as NumericMeasure, value, { temperatureUnit });

  if (!counts.count) {
    const last = 'value' in latest ? `${format(latest.value)} ` : '';
    return {
      value: 'stale',
      text: `stale, last ${last || 'observed '}${observed}`,
      tone: 'neutral',
    };
  }
  const notes = [
    ...(counts.count > 1 && isNumeric(measure)
      ? [`mean of ${counts.count} sensors`]
      : []),
    ...(counts.staleCount ? [`without ${counts.staleCount} stale`] : []),
    ...(unknownCount ? [`without ${unknownCount} unknown`] : []),
    ...(relevant.every(({ reachable }) => !reachable)
      ? [`observed ${observed}, can't be reached now`]
      : []),
  ];
  const withNotes = (text: string) => [text, ...notes].join(', ');

  if (measure === 'motion') {
    const { detected, lastDetectedAt } = summary.motion!;
    if (detected) {
      return {
        value: 'motion',
        text: withNotes('motion now'),
        tone: 'warning',
      };
    }
    const isRecent =
      lastDetectedAt !== undefined &&
      now - Date.parse(lastDetectedAt) <= RECENT_MS;
    return {
      value: isRecent ? 'recent' : 'still',
      text: withNotes(
        lastDetectedAt
          ? `no motion, last seen ${ago(lastDetectedAt, now)}`
          : 'no motion',
      ),
      tone: isRecent ? 'info' : 'success',
    };
  }
  if (measure === 'contact' || measure === 'leak') {
    // Nobody knows of the rest, so all of them can't be said to be closed or dry.
    const missing =
      (counts.staleCount && 'stale') || (unknownCount && 'unknown');
    const fine = (value: string): Pick<Description, 'value' | 'tone'> =>
      missing
        ? { value: missing, tone: 'neutral' }
        : { value, tone: 'success' };

    if (measure === 'leak') {
      const { detected, lastDetectedAt } = summary.leak!;
      if (detected) {
        return { value: 'leak', text: withNotes('leak now'), tone: 'danger' };
      }
      return {
        ...fine('dry'),
        text: withNotes(
          lastDetectedAt
            ? `no leak, last seen ${ago(lastDetectedAt, now)}`
            : 'no leak',
        ),
      };
    }
    const openCount = summary.contact!.openCount!;
    if (counts.count > 1) {
      const which = isLabelled ? '' : 'doors and windows ';
      return openCount
        ? {
            value: `${openCount} open`,
            text: withNotes(`${openCount} of ${counts.count} ${which}open`),
            tone: 'warning',
          }
        : {
            ...fine('closed'),
            text: withNotes(`all ${counts.count} ${which}closed`),
          };
    }
    const lastChangedAt = relevant
      .map(({ readings }) => readings.contact!)
      .find(reading => !isStale(reading, { staleAfterMs, now }))?.lastChangedAt;
    const text = withNotes(
      [
        `${isLabelled ? '' : 'door or window '}${
          openCount ? 'open' : 'closed'
        }`,
        ...(lastChangedAt ? [`changed ${ago(lastChangedAt, now)}`] : []),
      ].join(', '),
    );
    return openCount
      ? { value: 'open', text, tone: 'warning' }
      : { ...fine('closed'), text };
  }
  const amount = summary[measure]!.value!;
  const value = format(amount);
  return {
    value,
    text: withNotes(
      measure === 'humidity' && !isLabelled ? `${value} humidity` : value,
    ),
    level: levelOf(measure, amount),
  };
}
