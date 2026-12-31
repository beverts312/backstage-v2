import { EventLog, MAX_MOTION_MS } from './EventLog';

const START = 1_700_000_000_000;
const event = (change: object) => ({
  id: 'e1',
  type: 'motion',
  device: 'cam1',
  start: START,
  ...change,
});

describe('EventLog', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('ends motion whose end never comes, but not a leak', () => {
    const onTimeout = jest.fn();
    const log = new EventLog(onTimeout);
    log.apply(event({}));
    log.apply(event({ id: 'e2', type: 'sensorWaterLeak', device: 's1' }));
    jest.advanceTimersByTime(MAX_MOTION_MS - 1);
    expect(log.get('motion', 'cam1').active).toBe(true);
    // Another message about it starts the wait over.
    log.apply(event({ end: null }));
    jest.advanceTimersByTime(MAX_MOTION_MS - 1);
    expect(log.get('motion', 'cam1').active).toBe(true);
    jest.advanceTimersByTime(1);
    expect(log.get('motion', 'cam1')).toEqual({ active: false, lastAt: START });
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(log.get('leak', 's1').active).toBe(true);
  });

  it('goes on until every event has ended', () => {
    const log = new EventLog(() => {});
    log.apply(event({}));
    log.apply(event({ id: 'e2', type: 'smartDetectZone' }));
    log.apply(event({ end: START + 1 }));
    expect(log.get('motion', 'cam1').active).toBe(true);
    log.apply(event({ id: 'e2', type: 'smartDetectZone', end: START + 2 }));
    expect(log.get('motion', 'cam1')).toEqual({
      active: false,
      lastAt: START + 2,
      endedAt: START + 2,
    });
  });

  it('takes an end before its start, or without one', () => {
    const log = new EventLog(() => {});
    log.apply(event({ start: undefined, end: START + 5 }));
    log.apply(event({}));
    expect(log.get('motion', 'cam1')).toMatchObject({
      active: false,
      lastAt: START + 5,
    });
  });

  it('ignores what it does not know', () => {
    const log = new EventLog(() => {});
    log.apply(event({ type: 'smartAudioDetect' }));
    log.apply(event({ type: 'constructor' }));
    log.apply(event({ id: 7 }));
    log.apply({});
    expect(log.get('motion', 'cam1')).toEqual({ active: false });
  });
});
