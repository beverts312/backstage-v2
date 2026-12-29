import {
  SensorReadings,
  SensorState,
} from '@beverts312/backstage-plugin-sensors-common';
import { describeSensors, levelOf, scaleOf } from './describe';

const NOW = Date.parse('2026-01-10T12:00:00Z');
const before = (minutes: number) =>
  new Date(NOW - minutes * 60_000).toISOString();
const sensor = (readings: SensorReadings, reachable = true): SensorState => ({
  reachable,
  readings,
});
const options = {
  staleAfterMs: 2 * 60 * 60_000,
  temperatureUnit: 'celsius' as const,
  now: NOW,
};
const temperature = (value: number, minutes = 0) => ({
  temperature: { value, observedAt: before(minutes) },
});

describe('levelOf', () => {
  it('has the values between its stops, and stays from 0 to 1', () => {
    expect(levelOf('temperature', 21)).toBe(0.5);
    expect(levelOf('temperature', -40)).toBe(0);
    expect(levelOf('temperature', 60)).toBe(1);
    expect(levelOf('humidity', 40)).toBeCloseTo(0.35);
    expect(levelOf('light', 0)).toBe(0);
  });

  it('tells rooms apart, and what it is like outdoors', () => {
    const levels = (values: number[], measure: 'temperature' | 'light') =>
      values.map(value => levelOf(measure, value));
    for (const list of [
      levels([-10, 5, 17, 20, 23, 26, 38], 'temperature'),
      levels([1, 20, 100, 400, 1_000, 20_000, 90_000], 'light'),
    ]) {
      list.slice(1).forEach((level, i) => {
        expect(level - list[i]).toBeGreaterThan(0.05);
      });
    }
  });
});

describe('scaleOf', () => {
  it('says what its ends and middle are, in the unit to show', () => {
    expect(scaleOf('temperature', 'fahrenheit')).toEqual({
      colors: 'diverging',
      from: '-4 °F',
      middle: '70 °F',
      to: '113 °F',
    });
    expect(scaleOf('humidity', 'celsius').middle).toBe('50%');
  });
});

describe('describeSensors', () => {
  it('has nothing for what none measures', () => {
    expect(describeSensors('light', [], options)).toBeUndefined();
    expect(
      describeSensors('light', [sensor(temperature(20))], options),
    ).toBeUndefined();
  });

  it('has the mean of several, without stale ones', () => {
    const sensors = [sensor(temperature(20)), sensor(temperature(23))];
    expect(describeSensors('temperature', sensors, options)).toEqual({
      value: '21.5 °C',
      text: '21.5 °C, mean of 2 sensors',
      level: expect.closeTo(0.519, 2),
    });
    expect(
      describeSensors(
        'temperature',
        [sensors[0], sensor(temperature(40, 180))],
        options,
      )!.text,
    ).toBe('20.0 °C, without 1 stale');
  });

  it('names humidity, unless it has a label', () => {
    const sensors = [
      sensor({ humidity: { value: 45, observedAt: before(0) } }),
    ];
    const textOf = (isLabelled?: boolean) =>
      describeSensors('humidity', sensors, { ...options, isLabelled })!.text;
    expect(textOf()).toBe('45% humidity');
    expect(textOf(true)).toBe('45%');
  });

  it('says when all are stale, with the latest', () => {
    expect(
      describeSensors(
        'temperature',
        [sensor(temperature(20, 300)), sensor(temperature(23, 180))],
        options,
      ),
    ).toEqual({
      value: 'stale',
      text: 'stale, last 23.0 °C 3 hours ago',
      tone: 'neutral',
    });
    expect(
      describeSensors(
        'motion',
        [sensor({ motion: { detected: true, observedAt: before(180) } })],
        options,
      ),
    ).toEqual({
      value: 'stale',
      text: 'stale, last observed 3 hours ago',
      tone: 'neutral',
    });
  });

  it("says when a sensor is out of reach, unless another isn't", () => {
    const away = sensor(temperature(20, 20), false);
    expect(describeSensors('temperature', [away], options)!.text).toBe(
      "20.0 °C, observed 20 minutes ago, can't be reached now",
    );
    expect(
      describeSensors('temperature', [away, sensor(temperature(20))], options)!
        .text,
    ).toBe('20.0 °C, mean of 2 sensors');
  });

  it.each([
    [{ detected: true }, 'motion', 'motion now', 'warning'],
    [
      { detected: false, lastDetectedAt: before(5) },
      'recent',
      'no motion, last seen 5 minutes ago',
      'info',
    ],
    [
      { detected: false, lastDetectedAt: before(60) },
      'still',
      'no motion, last seen 1 hour ago',
      'success',
    ],
    [{ detected: false }, 'still', 'no motion', 'success'],
  ])('tells motion now, recently and not: %j', (motion, value, text, tone) => {
    const sensors = [sensor({ motion: { ...motion, observedAt: before(0) } })];
    expect(describeSensors('motion', sensors, options)).toEqual({
      value,
      text,
      tone,
    });
  });
});
