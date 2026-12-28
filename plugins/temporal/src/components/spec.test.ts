import { formatCalendar, formatSpec } from './spec';

const calendar = {
  second: '0',
  minute: '5',
  hour: '9',
  dayOfMonth: '*',
  month: '*',
  dayOfWeek: '*',
  year: '*',
};

it.each([
  [{}, 'Every day at 09:05'],
  [{ dayOfWeek: '1-5' }, 'Weekdays at 09:05'],
  [{ dayOfWeek: '0,3' }, 'Sun, Wed at 09:05'],
  [{ dayOfWeek: '1-3' }, 'Cron 5 9 * * 1-3'],
  [{ minute: '*/15', hour: '*' }, 'Cron */15 * * * *'],
  [{ dayOfMonth: '1' }, 'Cron 5 9 1 * *'],
  [{ second: '30', year: '2027' }, 'Cron 5 9 * * *, second 30, year 2027'],
])('formats %j', (change, text) => {
  expect(formatCalendar({ ...calendar, ...change })).toBe(text);
});

it('has a line for each, with the time zone', () => {
  expect(
    formatSpec({
      calendars: [calendar],
      intervals: [
        { everySeconds: 86_400 },
        { everySeconds: 7200, offsetSeconds: 60 },
      ],
      excluded: [],
      timezone: 'America/Denver',
    }),
  ).toEqual([
    'Every day at 09:05 (America/Denver)',
    'Every 1d',
    'Every 2h, offset by 1m',
  ]);
});
