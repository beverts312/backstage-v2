import {
  CalendarEvent,
  EventInput,
  EventOccurrence,
  OccurrenceOverrides,
  eventInputSchema,
  occurrenceExceptionInputSchema,
} from '@beverts312/backstage-plugin-calendar-common';
import { DateTime } from 'luxon';

/** How an event repeats, as the form offers it. */
export type Repeat =
  | 'none'
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'YEARLY'
  | 'custom';

/** The event form's contents, before validation. */
export interface EventFormValues {
  title: string;
  description: string;
  allDay: boolean;
  /** `YYYY-MM-DD`, in the event's time zone. */
  startDate: string;
  /** `HH:mm`; unused for all-day events. */
  startTime: string;
  /** For all-day events, the last day (inclusive). */
  endDate: string;
  endTime: string;
  timeZone: string;
  repeat: Repeat;
  /** The last day the event repeats on, `YYYY-MM-DD`; empty for no end. */
  until: string;
  /** The rule itself, when `repeat` is `custom`. */
  customRule: string;
  location: string;
  url: string;
  category: string;
  ownerRef: string;
  /** Entity refs, separated by commas or new lines. */
  entityRefs: string;
}

/** Form field names that a validation error can be shown on. */
export type EventFormErrors = Partial<Record<keyof EventFormValues, string>>;

const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/** The viewer's time zone. */
export function localTimeZone(): string {
  return DateTime.local().zoneName ?? 'UTC';
}

/** All time zones this browser knows, with `current` first if missing. */
export function timeZoneOptions(current: string): string[] {
  const supported = (
    Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
  ).supportedValuesOf?.('timeZone') ?? ['UTC'];
  return supported.includes(current) ? supported : [current, ...supported];
}

/** Defaults for a new event on `day`: 09:00 to 10:00 in the viewer's zone. */
export function newEventValues(day: string): EventFormValues {
  return {
    title: '',
    description: '',
    allDay: false,
    startDate: day,
    startTime: '09:00',
    endDate: day,
    endTime: '10:00',
    timeZone: localTimeZone(),
    repeat: 'none',
    until: '',
    customRule: '',
    location: '',
    url: '',
    category: '',
    ownerRef: '',
    entityRefs: '',
  };
}

/** Splits a simple rule the form can show; anything else is custom. */
function parseRule(
  rule: string | null,
  startDate: string,
): Pick<EventFormValues, 'repeat' | 'until' | 'customRule'> {
  if (!rule) {
    return { repeat: 'none', until: '', customRule: '' };
  }
  const weekday = WEEKDAYS[DateTime.fromISO(startDate).weekday - 1];
  const match = rule.match(
    /^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(?:;BYDAY=([A-Z]{2}))?(?:;UNTIL=(\d{4})(\d{2})(\d{2}))?$/,
  );
  if (match) {
    const [, freq, byDay, y, m, d] = match;
    if (!byDay || (freq === 'WEEKLY' && byDay === weekday)) {
      return {
        repeat: freq as Repeat,
        until: y ? `${y}-${m}-${d}` : '',
        customRule: '',
      };
    }
  }
  return { repeat: 'custom', until: '', customRule: rule };
}

/** The form's values for an existing event, in the event's time zone. */
export function eventToValues(event: CalendarEvent): EventFormValues {
  let start: DateTime;
  let end: DateTime;
  if (event.allDay) {
    start = DateTime.fromISO(event.start);
    end = DateTime.fromISO(event.end).minus({ days: 1 });
  } else {
    start = DateTime.fromISO(event.start, { zone: event.timeZone });
    end = DateTime.fromISO(event.end, { zone: event.timeZone });
  }
  const startDate = start.toISODate()!;
  return {
    title: event.title,
    description: event.description,
    allDay: event.allDay,
    startDate,
    startTime: event.allDay ? '09:00' : start.toFormat('HH:mm'),
    endDate: end.toISODate()!,
    endTime: event.allDay ? '10:00' : end.toFormat('HH:mm'),
    timeZone: event.timeZone,
    ...parseRule(event.rrule, startDate),
    location: event.location ?? '',
    url: event.url ?? '',
    category: event.category ?? '',
    ownerRef: event.ownerRef ?? '',
    entityRefs: event.entityRefs.join(', '),
  };
}

/** A date and time in a zone, as an ISO string with offset, or undefined. */
function zonedInstant(date: string, timeValue: string, zone: string) {
  const value = DateTime.fromISO(`${date}T${timeValue}`, { zone });
  return value.isValid
    ? value.toISO({ suppressMilliseconds: true })!
    : undefined;
}

function buildRule(values: EventFormValues): string | null {
  if (values.repeat === 'none') {
    return null;
  }
  if (values.repeat === 'custom') {
    return values.customRule.trim() || null;
  }
  let rule = `FREQ=${values.repeat}`;
  if (values.repeat === 'WEEKLY') {
    const weekday = DateTime.fromISO(values.startDate).weekday;
    if (weekday) {
      rule += `;BYDAY=${WEEKDAYS[weekday - 1]}`;
    }
  }
  if (values.until) {
    rule += `;UNTIL=${values.until.replaceAll('-', '')}`;
  }
  return rule;
}

/** Maps a validation issue's field to the form field to show it on. */
const FIELD_FOR: Record<string, keyof EventFormValues> = {
  title: 'title',
  description: 'description',
  start: 'startDate',
  end: 'endDate',
  timeZone: 'timeZone',
  rrule: 'repeat',
  location: 'location',
  url: 'url',
  category: 'category',
  ownerRef: 'ownerRef',
  entityRefs: 'entityRefs',
};

/**
 * Turns the form's values into an event for the API, checking them with the
 * same rules as the backend. Returns either the input or field errors.
 */
export function validateEvent(
  values: EventFormValues,
  categories?: string[],
): { input?: EventInput; errors: EventFormErrors } {
  const errors: EventFormErrors = {};
  let start: string | undefined;
  let end: string | undefined;
  if (values.allDay) {
    start = values.startDate;
    const last = DateTime.fromISO(values.endDate);
    end = last.isValid ? last.plus({ days: 1 }).toISODate()! : undefined;
  } else {
    start = zonedInstant(values.startDate, values.startTime, values.timeZone);
    end = zonedInstant(values.endDate, values.endTime, values.timeZone);
  }
  if (!start) errors.startDate = 'Enter a start date and time';
  if (!end) errors.endDate = 'Enter an end date and time';
  if (!start || !end) {
    return { errors };
  }

  // Checked here too: the schema only compares them once every other field
  // is valid, and the form shows all errors at once.
  const after = values.allDay
    ? end > start
    : DateTime.fromISO(end) > DateTime.fromISO(start);
  if (!after) {
    errors.endDate = 'Must be after start';
  }

  const input: EventInput = {
    title: values.title,
    description: values.description || null,
    allDay: values.allDay,
    start,
    end,
    timeZone: values.timeZone,
    rrule: buildRule(values),
    location: values.location || null,
    url: values.url || null,
    category: values.category || null,
    ownerRef: values.ownerRef || null,
    entityRefs: values.entityRefs
      .split(/[\s,]+/)
      .map(ref => ref.trim())
      .filter(Boolean),
  };

  const result = eventInputSchema({ categories }).safeParse(input);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const field = FIELD_FOR[String(issue.path[0])] ?? 'title';
      errors[field] ??= issue.message;
    }
  }
  return Object.keys(errors).length > 0 ? { errors } : { input, errors };
}

/** The form for one occurrence: the fields an occurrence can change. */
export interface OccurrenceFormValues {
  title: string;
  description: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  url: string;
}

/** The form's values for an occurrence, in its event's time zone. */
export function occurrenceToValues(
  occurrence: EventOccurrence,
): OccurrenceFormValues {
  const zone = occurrence.timeZone;
  const start = occurrence.allDay
    ? DateTime.fromISO(occurrence.start)
    : DateTime.fromISO(occurrence.start, { zone });
  const end = occurrence.allDay
    ? DateTime.fromISO(occurrence.end).minus({ days: 1 })
    : DateTime.fromISO(occurrence.end, { zone });
  return {
    title: occurrence.title,
    description: occurrence.description,
    startDate: start.toISODate()!,
    startTime: occurrence.allDay ? '' : start.toFormat('HH:mm'),
    endDate: end.toISODate()!,
    endTime: occurrence.allDay ? '' : end.toFormat('HH:mm'),
    location: occurrence.location ?? '',
    url: occurrence.url ?? '',
  };
}

/** Builds and checks the overrides for one occurrence. */
export function validateOccurrence(
  occurrence: EventOccurrence,
  values: OccurrenceFormValues,
): {
  overrides?: OccurrenceOverrides;
  errors: Partial<Record<keyof OccurrenceFormValues, string>>;
} {
  const errors: Partial<Record<keyof OccurrenceFormValues, string>> = {};
  let start: string | undefined;
  let end: string | undefined;
  if (occurrence.allDay) {
    start = values.startDate;
    const last = DateTime.fromISO(values.endDate);
    end = last.isValid ? last.plus({ days: 1 }).toISODate()! : undefined;
  } else {
    start = zonedInstant(
      values.startDate,
      values.startTime,
      occurrence.timeZone,
    );
    end = zonedInstant(values.endDate, values.endTime, occurrence.timeZone);
  }
  if (!start) errors.startDate = 'Enter a start date and time';
  if (!end) errors.endDate = 'Enter an end date and time';
  if (!start || !end) {
    return { errors };
  }
  const overrides: OccurrenceOverrides = {
    title: values.title,
    description: values.description,
    start,
    end,
    location: values.location || null,
    url: values.url || null,
  };
  const result = occurrenceExceptionInputSchema(occurrence.allDay).safeParse({
    originalStart: occurrence.originalStart,
    overrides,
  });
  if (!result.success) {
    for (const issue of result.error.issues) {
      const path = issue.path.map(String);
      let field = (path[path.length - 1] ??
        'title') as keyof OccurrenceFormValues;
      if (path.includes('start')) field = 'startDate';
      else if (path.includes('end')) field = 'endDate';
      errors[field in values ? field : 'title'] ??= issue.message;
    }
    return { errors };
  }
  return { overrides, errors };
}
