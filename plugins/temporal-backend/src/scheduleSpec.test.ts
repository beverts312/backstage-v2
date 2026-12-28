import { toSpec } from './scheduleSpec';

describe('toSpec', () => {
  it('writes ranges as in cron', () => {
    const [calendar] = toSpec({
      structuredCalendar: [
        {
          second: [{}],
          minute: [{ start: 0, end: 59, step: 15 }],
          hour: [
            { start: 8, end: 17, step: 3 },
            // An end before the start is the start.
            { start: 22, end: 0 },
          ],
          dayOfMonth: [{ start: 1, end: 31, step: 1 }],
          month: [],
          dayOfWeek: [{ start: 0, end: 6 }],
          year: [{ start: 2027 }],
        },
      ],
    }).calendars;
    expect(calendar).toEqual({
      second: '0',
      minute: '*/15',
      hour: '8-17/3,22',
      dayOfMonth: '*',
      month: '*',
      dayOfWeek: '*',
      year: '2027',
    });
  });

  it('copes with nothing', () => {
    const empty = { calendars: [], intervals: [], excluded: [] };
    expect(toSpec(undefined)).toEqual(empty);
    expect(toSpec({ jitter: { nanos: 0 } })).toEqual(empty);
  });

  it('keeps parts of a second', () => {
    expect(toSpec({ jitter: { nanos: 500_000_000 } }).jitterSeconds).toBe(0.5);
  });
});
