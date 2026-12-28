import {
  TemporalScheduleCalendar,
  TemporalScheduleSpec,
} from '@beverts312/backstage-plugin-temporal-common';
import { formatDuration } from './format';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function daysOf(dayOfWeek: string): string | undefined {
  if (dayOfWeek === '*') {
    return 'Every day';
  }
  if (dayOfWeek === '1-5') {
    return 'Weekdays';
  }
  return /^[0-6](,[0-6])*$/.test(dayOfWeek)
    ? dayOfWeek
        .split(',')
        .map(day => DAYS[Number(day)])
        .join(', ')
    : undefined;
}

/** `Weekdays at 03:30` for what is simple, or else as in cron. */
export function formatCalendar(calendar: TemporalScheduleCalendar): string {
  const { second, minute, hour, dayOfMonth, month, dayOfWeek, year } = calendar;
  const days = daysOf(dayOfWeek);
  if (
    days &&
    [second, minute, hour].every(part => /^\d+$/.test(part)) &&
    second === '0' &&
    [dayOfMonth, month, year].every(part => part === '*')
  ) {
    return `${days} at ${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
  }
  return [
    `Cron ${minute} ${hour} ${dayOfMonth} ${month} ${dayOfWeek}`,
    second !== '0' && `second ${second}`,
    year !== '*' && `year ${year}`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** A line for each calendar and interval. */
export function formatSpec(spec: TemporalScheduleSpec): string[] {
  return [
    ...spec.calendars.map(
      calendar => `${formatCalendar(calendar)} (${spec.timezone ?? 'UTC'})`,
    ),
    ...spec.intervals.map(({ everySeconds, offsetSeconds }) =>
      [
        `Every ${formatDuration(everySeconds)}`,
        offsetSeconds && `offset by ${formatDuration(offsetSeconds)}`,
      ]
        .filter(Boolean)
        .join(', '),
    ),
  ];
}
