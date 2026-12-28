import {
  TemporalScheduleCalendar,
  TemporalScheduleSpec,
} from '@beverts312/backstage-plugin-temporal-common';
import { present, toSeconds, toTime } from './convert';
import { WorkflowService } from './TemporalRequests';

type RawSpec = NonNullable<
  NonNullable<
    Awaited<ReturnType<WorkflowService['describeSchedule']>>['schedule']
  >['spec']
>;
type RawCalendar = NonNullable<RawSpec['structuredCalendar']>[number];
type RawRange = NonNullable<RawCalendar['hour']>[number];

/** Ranges as in cron, such as `1-5` or `0-59/15`. `*` is every value. */
function toCron(
  ranges: RawRange[] | null | undefined,
  min: number,
  max: number,
): string {
  const parts = (ranges ?? []).map(range => {
    const start = range.start ?? 0;
    const end = Math.max(range.end ?? 0, start);
    const step = range.step || 1;
    const isAll = start <= min && end >= max;
    const span = start === end ? `${start}` : `${start}-${end}`;
    return `${isAll ? '*' : span}${step > 1 && end > start ? `/${step}` : ''}`;
  });
  return parts.join(',');
}

/** Temporal turns cron expressions into these too. */
function toCalendar(calendar: RawCalendar): TemporalScheduleCalendar {
  return {
    second: toCron(calendar.second, 0, 59) || '0',
    minute: toCron(calendar.minute, 0, 59) || '0',
    hour: toCron(calendar.hour, 0, 23) || '0',
    dayOfMonth: toCron(calendar.dayOfMonth, 1, 31) || '*',
    month: toCron(calendar.month, 1, 12) || '*',
    dayOfWeek: toCron(calendar.dayOfWeek, 0, 6) || '*',
    year: toCron(calendar.year, -Infinity, Infinity) || '*',
    ...present({ comment: calendar.comment }),
  };
}

export function toSpec(spec: RawSpec | null | undefined): TemporalScheduleSpec {
  return {
    calendars: (spec?.structuredCalendar ?? []).map(toCalendar),
    intervals: (spec?.interval ?? []).map(({ interval, phase }) => ({
      everySeconds: toSeconds(interval) ?? 0,
      ...present({ offsetSeconds: toSeconds(phase) }),
    })),
    excluded: (spec?.excludeStructuredCalendar ?? []).map(toCalendar),
    ...present({
      startTime: toTime(spec?.startTime),
      endTime: toTime(spec?.endTime),
      jitterSeconds: toSeconds(spec?.jitter),
      timezone: spec?.timezoneName,
    }),
  };
}
