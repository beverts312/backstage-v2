import { EventOccurrence } from '@beverts312/backstage-plugin-calendar-common';
import { DateTime } from 'luxon';

/*
 * Dates on screen are in the viewer's time zone (luxon's default zone). A
 * day is identified by its ISO date, `YYYY-MM-DD`. All-day occurrences keep
 * their dates; timed ones are placed on the days they cover locally.
 */

/** The calendar page's views. */
export type CalendarView = 'month' | 'week' | 'agenda';

/** How many days the agenda view covers. */
export const AGENDA_DAYS = 30;

/** Today, in the viewer's time zone. */
export function today(): string {
  return DateTime.local().toISODate()!;
}

/** The days a view shows around `anchor`, and the range to fetch. */
export function viewRange(
  view: CalendarView,
  anchor: string,
): { days: string[]; from: Date; to: Date } {
  const day = DateTime.fromISO(anchor).startOf('day');
  let start: DateTime;
  let count: number;
  if (view === 'month') {
    // Six weeks from the Monday on or before the 1st fit any month.
    start = day.startOf('month').startOf('week');
    count = 42;
  } else if (view === 'week') {
    start = day.startOf('week');
    count = 7;
  } else {
    start = day;
    count = AGENDA_DAYS;
  }
  const days = Array.from(
    { length: count },
    (_, i) => start.plus({ days: i }).toISODate()!,
  );
  return {
    days,
    from: start.toJSDate(),
    to: start.plus({ days: count }).toJSDate(),
  };
}

/** The anchor one step before or after, for the view's prev/next buttons. */
export function shiftAnchor(
  view: CalendarView,
  anchor: string,
  step: -1 | 1,
): string {
  const day = DateTime.fromISO(anchor);
  const shifted =
    view === 'month'
      ? day.plus({ months: step })
      : day.plus({ days: step * (view === 'week' ? 7 : AGENDA_DAYS) });
  return shifted.toISODate()!;
}

/** A heading for the view, e.g. "December 2026" or "21 – 27 Dec 2026". */
export function viewTitle(view: CalendarView, anchor: string): string {
  const { days } = viewRange(view, anchor);
  if (view === 'month') {
    return DateTime.fromISO(anchor).toLocaleString({
      month: 'long',
      year: 'numeric',
    });
  }
  const first = DateTime.fromISO(days[0]);
  const last = DateTime.fromISO(days[days.length - 1]);
  return `${first.toLocaleString({
    day: 'numeric',
    month: 'short',
  })} – ${last.toLocaleString(DateTime.DATE_MED)}`;
}

/** When an occurrence starts and ends, in the viewer's time zone. */
export function occurrenceSpan(occurrence: EventOccurrence): {
  start: DateTime;
  end: DateTime;
} {
  return occurrence.allDay
    ? {
        start: DateTime.fromISO(occurrence.start),
        end: DateTime.fromISO(occurrence.end),
      }
    : {
        start: DateTime.fromISO(occurrence.start).toLocal(),
        end: DateTime.fromISO(occurrence.end).toLocal(),
      };
}

/** The days an occurrence covers, in the viewer's time zone. */
export function occurrenceDays(occurrence: EventOccurrence): string[] {
  const { start, end } = occurrenceSpan(occurrence);
  const first = start.startOf('day');
  // The end is exclusive: an event ending at midnight doesn't cover that day.
  const last = DateTime.max(
    first,
    end.minus({ milliseconds: 1 }).startOf('day'),
  );
  const days: string[] = [];
  for (let day = first; day <= last; day = day.plus({ days: 1 })) {
    days.push(day.toISODate()!);
  }
  return days;
}

/** Groups occurrences by the days they cover. */
export function occurrencesByDay(
  occurrences: EventOccurrence[],
): Map<string, EventOccurrence[]> {
  const byDay = new Map<string, EventOccurrence[]>();
  for (const occurrence of occurrences) {
    for (const day of occurrenceDays(occurrence)) {
      const list = byDay.get(day) ?? [];
      list.push(occurrence);
      byDay.set(day, list);
    }
  }
  return byDay;
}

const time = (value: DateTime) => value.toLocaleString(DateTime.TIME_SIMPLE);
const shortDate = (value: DateTime) =>
  value.toLocaleString({ weekday: 'short', day: 'numeric', month: 'short' });

/**
 * When an occurrence happens, for one line of text: "All day", "9:00 AM –
 * 9:15 AM", or with dates when it spans several days.
 */
export function formatOccurrenceTime(occurrence: EventOccurrence): string {
  const { start, end } = occurrenceSpan(occurrence);
  if (occurrence.allDay) {
    const last = end.minus({ days: 1 });
    return last.hasSame(start, 'day')
      ? 'All day'
      : `${shortDate(start)} – ${shortDate(last)}`;
  }
  return start.hasSame(end.minus({ milliseconds: 1 }), 'day')
    ? `${time(start)} – ${time(end)}`
    : `${shortDate(start)}, ${time(start)} – ${shortDate(end)}, ${time(end)}`;
}

/**
 * When an occurrence happens, with its date: "Mon, Dec 21, 9:00 AM – 9:15
 * AM" or "Thu, Dec 24 – Sat, Dec 26".
 */
export function formatOccurrenceWhen(occurrence: EventOccurrence): string {
  const { start, end } = occurrenceSpan(occurrence);
  if (occurrence.allDay) {
    const last = end.minus({ days: 1 });
    return last.hasSame(start, 'day')
      ? `${shortDate(start)}, all day`
      : `${shortDate(start)} – ${shortDate(last)}`;
  }
  return start.hasSame(end.minus({ milliseconds: 1 }), 'day')
    ? `${shortDate(start)}, ${time(start)} – ${time(end)}`
    : `${shortDate(start)}, ${time(start)} – ${shortDate(end)}, ${time(end)}`;
}

/** A day's heading, e.g. "Monday, December 21". */
export function formatDay(day: string): string {
  return DateTime.fromISO(day).toLocaleString({
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}
