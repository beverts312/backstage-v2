import { InputError } from '@backstage/errors';
import {
  CalendarEvent,
  EventException,
  EventOccurrence,
  MAX_OCCURRENCES_PER_REQUEST,
} from '@beverts312/backstage-plugin-calendar-common';
import { DateTime } from 'luxon';
import { RRule } from 'rrule';

/*
 * Recurrence is expanded in "floating" time: a JavaScript Date whose UTC
 * fields hold the event's local wall-clock time. rrule then repeats the local
 * time (09:00 every Monday), and each result is turned back into a real
 * instant in the event's time zone, so daylight saving changes move the UTC
 * time, not the local one. rrule's own TZID support is avoided on purpose:
 * it depends on the host's time zone.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** The most occurrences walked to find where a finite series ends. */
const MAX_SERIES_WALK = 10_000;

/** The event fields recurrence needs. */
export type RecurringEvent = Pick<
  CalendarEvent,
  'allDay' | 'start' | 'end' | 'timeZone' | 'rrule'
>;

/** A wall-clock time in `zone`, as a floating Date. */
function toFloating(instant: Date, zone: string): Date {
  const local = DateTime.fromJSDate(instant, { zone });
  return new Date(
    Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
      local.millisecond,
    ),
  );
}

/**
 * The instant at which a floating Date's wall-clock time happens in `zone`.
 * A time skipped by a daylight saving change moves forward, as luxon does.
 */
function fromFloating(floating: Date, zone: string): Date {
  return DateTime.fromObject(
    {
      year: floating.getUTCFullYear(),
      month: floating.getUTCMonth() + 1,
      day: floating.getUTCDate(),
      hour: floating.getUTCHours(),
      minute: floating.getUTCMinutes(),
      second: floating.getUTCSeconds(),
      millisecond: floating.getUTCMilliseconds(),
    },
    { zone },
  ).toJSDate();
}

/** `YYYY-MM-DD` as a floating midnight. */
function dateToFloating(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

function floatingToDate(floating: Date): string {
  return floating.toISOString().slice(0, 10);
}

/** The instant a day starts in `zone`. */
function startOfDay(date: string, zone: string): Date {
  return fromFloating(dateToFloating(date), zone);
}

/** The real interval of an event or occurrence, for range checks. */
function interval(
  allDay: boolean,
  start: string,
  end: string,
  zone: string,
): { start: Date; end: Date } {
  return allDay
    ? { start: startOfDay(start, zone), end: startOfDay(end, zone) }
    : { start: new Date(start), end: new Date(end) };
}

/** The series start as a floating Date. */
function floatingStart(event: RecurringEvent): Date {
  return event.allDay
    ? dateToFloating(event.start)
    : toFloating(new Date(event.start), event.timeZone);
}

/** Builds the rule for a recurring event, in floating time. */
function buildRule(event: RecurringEvent & { rrule: string }): RRule {
  const options = RRule.parseString(event.rrule);
  options.dtstart = floatingStart(event);
  if (options.until) {
    // A date-only UNTIL is a local date, and includes that whole day; one
    // with a time is UTC.
    const dateOnly = /(^|;)UNTIL=\d{8}(;|$)/.test(event.rrule);
    options.until = dateOnly
      ? new Date(options.until.getTime() + DAY_MS - 1)
      : toFloating(options.until, event.timeZone);
  }
  return new RRule(options);
}

/**
 * The length of an event: milliseconds for a timed event, days for an
 * all-day one.
 */
function eventLength(event: RecurringEvent): number {
  return event.allDay
    ? Math.round(
        (dateToFloating(event.end).getTime() -
          dateToFloating(event.start).getTime()) /
          DAY_MS,
      )
    : new Date(event.end).getTime() - new Date(event.start).getTime();
}

/** One occurrence's start and end, from its floating start. */
function occurrenceTimes(
  event: RecurringEvent,
  floating: Date,
): { originalStart: string; start: string; end: string } {
  if (event.allDay) {
    const start = floatingToDate(floating);
    const end = floatingToDate(
      new Date(floating.getTime() + eventLength(event) * DAY_MS),
    );
    return { originalStart: start, start, end };
  }
  const startInstant = fromFloating(floating, event.timeZone);
  const start = startInstant.toISOString();
  const end = new Date(
    startInstant.getTime() + eventLength(event),
  ).toISOString();
  return { originalStart: start, start, end };
}

/**
 * Whether `originalStart` is the start of one of the series' occurrences
 * (or, for a one-off event, its start).
 */
export function isSeriesOccurrence(
  event: RecurringEvent,
  originalStart: string,
): boolean {
  if (!event.rrule) {
    return originalStart === event.start;
  }
  const rule = buildRule({ ...event, rrule: event.rrule });
  const floating = event.allDay
    ? dateToFloating(originalStart)
    : toFloating(new Date(originalStart), event.timeZone);
  const [match] = rule.between(
    new Date(floating.getTime() - 1000),
    new Date(floating.getTime() + 1000),
    true,
  );
  return (
    match !== undefined &&
    occurrenceTimes(event, match).originalStart === originalStart
  );
}

/**
 * The span that every occurrence of an event falls in, padded by a day on
 * each side, for finding candidate events in the database. `end` is
 * undefined for a series without an end.
 */
export function eventBounds(
  event: RecurringEvent & { exceptions?: EventException[] },
): { start: Date; end: Date | undefined } {
  const first = interval(event.allDay, event.start, event.end, event.timeZone);
  let start = first.start;
  let end: Date | undefined = first.end;

  if (event.rrule) {
    const rule = buildRule({ ...event, rrule: event.rrule });
    const { count, until } = rule.origOptions;
    if (count === undefined && until === undefined) {
      end = undefined;
    } else {
      let last: Date | undefined;
      let walked = 0;
      rule.all(date => {
        last = date;
        walked += 1;
        return walked < MAX_SERIES_WALK;
      });
      if (walked >= MAX_SERIES_WALK || !last) {
        end = last ? undefined : end;
      } else {
        const times = occurrenceTimes(event, last);
        end = interval(
          event.allDay,
          times.start,
          times.end,
          event.timeZone,
        ).end;
      }
    }
  }

  for (const exception of event.exceptions ?? []) {
    const { start: moved, end: movedEnd } = exception.overrides ?? {};
    if (moved && movedEnd) {
      const span = interval(event.allDay, moved, movedEnd, event.timeZone);
      if (span.start < start) start = span.start;
      if (end && span.end > end) end = span.end;
    }
  }

  return {
    start: new Date(start.getTime() - DAY_MS),
    end: end && new Date(end.getTime() + DAY_MS),
  };
}

/** Builds an occurrence of `event` with optional changes. */
function toOccurrence(
  event: CalendarEvent,
  times: { originalStart: string; start: string; end: string },
  exception?: EventException,
): EventOccurrence {
  const overrides = exception?.overrides ?? {};
  return {
    eventId: event.id,
    originalStart: times.originalStart,
    title: overrides.title ?? event.title,
    description: overrides.description ?? event.description,
    allDay: event.allDay,
    start: overrides.start ?? times.start,
    end: overrides.end ?? times.end,
    timeZone: event.timeZone,
    location:
      overrides.location !== undefined ? overrides.location : event.location,
    url: overrides.url !== undefined ? overrides.url : event.url,
    category: event.category,
    ownerRef: event.ownerRef,
    entityRefs: event.entityRefs,
    recurring: event.rrule !== null,
    modified: exception !== undefined,
  };
}

/**
 * The occurrences of `events` that overlap `[from, to)`, sorted by start.
 * Cancelled occurrences are left out and changed ones applied; a changed
 * occurrence counts where it was moved to. Throws an `InputError` if there
 * are more than `limit` occurrences, so a client never gets a partial
 * calendar.
 */
export function expandOccurrences(
  events: CalendarEvent[],
  from: Date,
  to: Date,
  limit: number = MAX_OCCURRENCES_PER_REQUEST,
): EventOccurrence[] {
  const found: { occurrence: EventOccurrence; startsAt: number }[] = [];

  const add = (event: CalendarEvent, occurrence: EventOccurrence) => {
    const span = interval(
      event.allDay,
      occurrence.start,
      occurrence.end,
      event.timeZone,
    );
    if (span.start < to && span.end > from) {
      found.push({ occurrence, startsAt: span.start.getTime() });
      if (found.length > limit) {
        throw new InputError(
          `The range has more than ${limit} occurrences; ask for a shorter range`,
        );
      }
    }
  };

  for (const event of events) {
    if (!event.rrule) {
      add(
        event,
        toOccurrence(event, {
          originalStart: event.start,
          start: event.start,
          end: event.end,
        }),
      );
      continue;
    }

    const exceptions = new Map(
      event.exceptions.map(exception => [exception.originalStart, exception]),
    );
    const rule = buildRule({ ...event, rrule: event.rrule });
    // Occurrences that start up to one event length before `from` can still
    // overlap it; a day either side covers daylight saving shifts.
    const length = event.allDay
      ? eventLength(event) * DAY_MS
      : eventLength(event);
    const windowStart = new Date(
      toFloating(from, event.timeZone).getTime() - length - DAY_MS,
    );
    const windowEnd = new Date(
      toFloating(to, event.timeZone).getTime() + DAY_MS,
    );
    let walked = 0;
    rule.between(windowStart, windowEnd, true, date => {
      walked += 1;
      if (walked > limit * 2) {
        throw new InputError(
          `The range has more than ${limit} occurrences; ask for a shorter range`,
        );
      }
      const times = occurrenceTimes(event, date);
      if (!exceptions.has(times.originalStart)) {
        add(event, toOccurrence(event, times));
      }
      return true;
    });

    // Changed occurrences count where they are now, which may be outside the
    // window their original start falls in.
    for (const exception of event.exceptions) {
      if (!exception.cancelled) {
        const original = event.allDay
          ? dateToFloating(exception.originalStart)
          : toFloating(new Date(exception.originalStart), event.timeZone);
        add(
          event,
          toOccurrence(event, occurrenceTimes(event, original), exception),
        );
      }
    }
  }

  return found
    .sort(
      (a, b) =>
        a.startsAt - b.startsAt ||
        a.occurrence.title.localeCompare(b.occurrence.title),
    )
    .map(({ occurrence }) => occurrence);
}
