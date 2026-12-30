import { isStale, summarizeRoom } from './summary';
import { SensorReadings, SensorState } from './types';

const NOW = Date.parse('2026-01-01T12:00:00Z');
const options = { now: NOW, staleAfterMs: 60 * 60_000 };
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const sensor = (readings: SensorReadings, reachable = true): SensorState => ({
  reachable,
  readings,
});

describe('isStale', () => {
  it('is for readings older than the limit', () => {
    expect(isStale({ observedAt: ago(60) }, options)).toBe(false);
    expect(isStale({ observedAt: ago(61) }, options)).toBe(true);
  });

  it('trusts a clock that is ahead, and no time that it cannot read', () => {
    expect(isStale({ observedAt: ago(-5) }, options)).toBe(false);
    expect(isStale({ observedAt: 'yesterday' }, options)).toBe(true);
  });

  it('goes by the current time by default', () => {
    const observedAt = new Date().toISOString();
    expect(isStale({ observedAt }, { staleAfterMs: 60_000 })).toBe(false);
  });
});

describe('summarizeRoom', () => {
  it('is empty without sensors, or without readings', () => {
    expect(summarizeRoom([], options)).toEqual({});
    expect(Object.keys(summarizeRoom([sensor({})], options))).toEqual([]);
  });

  it('only counts readings that are all stale', () => {
    expect(
      summarizeRoom(
        [
          sensor({
            temperature: { value: 20, observedAt: ago(90) },
            motion: {
              detected: true,
              lastDetectedAt: ago(90),
              observedAt: ago(90),
            },
          }),
          sensor({ temperature: { value: 22, observedAt: ago(120) } }),
        ],
        options,
      ),
    ).toEqual({
      temperature: { count: 0, staleCount: 2 },
      motion: { count: 0, staleCount: 1 },
    });
  });

  it('has the mean of sensors that disagree, without stale ones', () => {
    expect(
      summarizeRoom(
        [
          sensor({ temperature: { value: 18, observedAt: ago(1) } }),
          sensor({ temperature: { value: 23, observedAt: ago(59) } }),
          sensor({ temperature: { value: 90, observedAt: ago(61) } }),
        ],
        options,
      ),
    ).toEqual({ temperature: { value: 20.5, count: 2, staleCount: 1 } });
  });

  it('has motion if any sensor detects it', () => {
    const still = { detected: false, observedAt: ago(1) };
    expect(
      summarizeRoom(
        [
          sensor({ motion: { ...still, lastDetectedAt: ago(30) } }),
          sensor({ motion: { detected: true, observedAt: ago(0) } }),
        ],
        options,
      ).motion,
    ).toEqual({
      detected: true,
      lastDetectedAt: ago(30),
      count: 2,
      staleCount: 0,
    });
  });

  it('has the last motion otherwise, whatever the time zone it is in', () => {
    const still = { detected: false, observedAt: ago(1) };
    expect(
      summarizeRoom(
        [
          // 11:50 and 11:40 UTC.
          sensor({
            motion: { ...still, lastDetectedAt: '2026-01-01T06:50:00-05:00' },
          }),
          sensor({ motion: { ...still, lastDetectedAt: ago(20) } }),
          sensor({ motion: still }),
        ],
        options,
      ).motion,
    ).toEqual({
      detected: false,
      lastDetectedAt: '2026-01-01T06:50:00-05:00',
      count: 3,
      staleCount: 0,
    });
  });

  it('is open if anything in it is, and says how many are', () => {
    const contact = (open: boolean, minutes = 1) =>
      sensor({ contact: { open, observedAt: ago(minutes) } });
    const summarize = (...sensors: SensorState[]) =>
      summarizeRoom(sensors, options).contact;
    expect(summarize(contact(false), contact(true), contact(false))).toEqual({
      open: true,
      openCount: 1,
      count: 3,
      staleCount: 0,
    });
    // One that was open too long ago to know says nothing of now.
    expect(summarize(contact(false), contact(true, 61))).toEqual({
      open: false,
      openCount: 0,
      count: 1,
      staleCount: 1,
    });
  });

  it('has a leak if any sensor detects it', () => {
    const dry = { detected: false, observedAt: ago(1) };
    expect(
      summarizeRoom(
        [
          sensor({ leak: { ...dry, lastDetectedAt: ago(30) } }),
          sensor({ leak: { detected: true, observedAt: ago(0) } }),
        ],
        options,
      ),
    ).toEqual({
      leak: {
        detected: true,
        lastDetectedAt: ago(30),
        count: 2,
        staleCount: 0,
      },
    });
  });

  it('is neither closed nor dry if all that says so is stale', () => {
    expect(
      summarizeRoom(
        [
          sensor({
            contact: { open: false, observedAt: ago(61) },
            leak: { detected: false, observedAt: ago(61) },
          }),
        ],
        options,
      ),
    ).toEqual({
      contact: { count: 0, staleCount: 1 },
      leak: { count: 0, staleCount: 1 },
    });
  });

  it('leaves out what no sensor measures', () => {
    expect(
      summarizeRoom(
        [
          sensor({
            humidity: { value: 40, observedAt: ago(1) },
            light: { value: 0, observedAt: ago(1) },
          }),
          sensor({ humidity: { value: 50, observedAt: ago(1) } }),
        ],
        options,
      ),
    ).toEqual({
      humidity: { value: 45, count: 2, staleCount: 0 },
      light: { value: 0, count: 1, staleCount: 0 },
    });
  });

  it('keeps the last reading of a sensor that is out of reach', () => {
    expect(
      summarizeRoom(
        [sensor({ light: { value: 5, observedAt: ago(10) } }, false)],
        options,
      ),
    ).toEqual({ light: { value: 5, count: 1, staleCount: 0 } });
  });
});
