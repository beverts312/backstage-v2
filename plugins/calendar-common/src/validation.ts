import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { Frequency, RRule } from 'rrule';
import { z } from 'zod';
import {
  MAX_EVENT_CATEGORY_LENGTH,
  MAX_EVENT_DESCRIPTION_LENGTH,
  MAX_EVENT_ENTITY_REFS,
  MAX_EVENT_LOCATION_LENGTH,
  MAX_EVENT_RRULE_LENGTH,
  MAX_EVENT_TITLE_LENGTH,
  MAX_EVENT_URL_LENGTH,
  MAX_OCCURRENCE_RANGE_DAYS,
} from './constants';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The recurrence frequencies a company event may use. */
const ALLOWED_FREQUENCIES = new Set<Frequency>([
  Frequency.YEARLY,
  Frequency.MONTHLY,
  Frequency.WEEKLY,
  Frequency.DAILY,
]);

/** RRULE parts that come from the event itself, not from its rule. */
const FORBIDDEN_RRULE_PARTS = ['DTSTART', 'TZID'];

/**
 * Whether `timeZone` is an IANA time zone this runtime knows, such as
 * `America/Denver` or `UTC`.
 *
 * @public
 */
export function isValidTimeZone(timeZone: string): boolean {
  // Named zones only: recent runtimes also accept offsets such as `+07:00`,
  // which have no daylight saving rules to follow.
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(timeZone)) {
    return false;
  }
  try {
    // eslint-disable-next-line no-new
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks an RFC 5545 recurrence rule, such as `FREQ=WEEKLY;BYDAY=MO`, and
 * returns it upper-cased, without an `RRULE:` prefix. Throws an `Error`
 * describing the problem if the rule is invalid.
 *
 * The rule may not contain `DTSTART` or `TZID`: an event's first occurrence
 * and time zone come from its `start` and `timeZone`. Only `YEARLY`,
 * `MONTHLY`, `WEEKLY` and `DAILY` rules are allowed.
 *
 * @public
 */
export function normalizeRecurrenceRule(rule: string): string {
  const normalized = rule
    .trim()
    .replace(/^RRULE:/i, '')
    .toUpperCase();
  if (!normalized) {
    throw new Error('The recurrence rule is empty');
  }
  if (/[\r\n]/.test(normalized)) {
    throw new Error('The recurrence rule must be a single RRULE line');
  }
  const parts = normalized.split(';').map(part => part.split('=')[0]);
  for (const forbidden of FORBIDDEN_RRULE_PARTS) {
    if (parts.includes(forbidden)) {
      throw new Error(
        `The recurrence rule may not contain ${forbidden}; it comes from the event's start and time zone`,
      );
    }
  }

  let options;
  try {
    options = RRule.parseString(normalized);
  } catch (error) {
    throw new Error(`Invalid recurrence rule: ${(error as Error).message}`);
  }
  if (options.freq === undefined || options.freq === null) {
    throw new Error('The recurrence rule must have a FREQ');
  }
  if (!ALLOWED_FREQUENCIES.has(options.freq)) {
    throw new Error(
      'The recurrence rule must repeat YEARLY, MONTHLY, WEEKLY or DAILY',
    );
  }
  for (const [key, value] of Object.entries(options)) {
    const values = Array.isArray(value) ? value : [value];
    if (
      values.some(
        v => v === undefined || (typeof v === 'number' && Number.isNaN(v)),
      )
    ) {
      throw new Error(`Invalid value for ${key.toUpperCase()}`);
    }
  }
  if (options.until && Number.isNaN(options.until.getTime())) {
    throw new Error('Invalid value for UNTIL');
  }
  if (options.count !== undefined && options.count !== null) {
    if (options.count < 1) {
      throw new Error('COUNT must be at least 1');
    }
  }
  if (options.interval !== undefined && options.interval < 1) {
    throw new Error('INTERVAL must be at least 1');
  }
  return normalized;
}

/**
 * A reference to a catalog entity, normalised to `kind:namespace/name` in
 * lower case. The namespace defaults to `default`.
 *
 * @public
 */
export const entityRefSchema = z.string().transform((value, ctx) => {
  try {
    return stringifyEntityRef(parseEntityRef(value));
  } catch (error) {
    ctx.addIssue({
      code: 'custom',
      message: `Invalid entity reference: ${(error as Error).message}`,
    });
    return z.NEVER;
  }
});

/**
 * A reference to a user or group entity, normalised like
 * {@link entityRefSchema}.
 *
 * @public
 */
export const ownerRefSchema = entityRefSchema.refine(
  ref => ref.startsWith('user:') || ref.startsWith('group:'),
  { message: 'Must be a reference to a user or group entity' },
);

/**
 * An IANA time zone, such as `America/Denver`.
 *
 * @public
 */
export const timeZoneSchema = z
  .string()
  .refine(isValidTimeZone, { message: 'Must be an IANA time zone' });

/**
 * A recurrence rule, normalised by {@link normalizeRecurrenceRule}.
 *
 * @public
 */
export const recurrenceRuleSchema = z
  .string()
  .max(MAX_EVENT_RRULE_LENGTH)
  .transform((value, ctx) => {
    try {
      return normalizeRecurrenceRule(value);
    } catch (error) {
      ctx.addIssue({ code: 'custom', message: (error as Error).message });
      return z.NEVER;
    }
  });

/**
 * A point in time with an offset, such as `2026-12-15T09:00:00-07:00`,
 * normalised to UTC (`2026-12-15T16:00:00.000Z`).
 *
 * @public
 */
export const instantSchema = z.iso
  .datetime({ offset: true })
  .transform(value => new Date(value).toISOString());

/**
 * A calendar date, `YYYY-MM-DD`.
 *
 * @public
 */
export const dateSchema = z.iso.date();

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform(value => (value ? value : null));

const urlSchema = z
  .string()
  .trim()
  .max(MAX_EVENT_URL_LENGTH)
  .refine(
    value => {
      try {
        const { protocol } = new URL(value);
        return protocol === 'http:' || protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Must be an http or https URL' },
  );

/** Checks a start or end against the event's kind: a date if all-day. */
function parseEventTime(
  value: string,
  allDay: boolean,
  path: string,
  ctx: z.RefinementCtx,
): string | undefined {
  const result = (allDay ? dateSchema : instantSchema).safeParse(value);
  if (!result.success) {
    ctx.addIssue({
      code: 'custom',
      path: [path],
      message: allDay
        ? 'Must be a date (YYYY-MM-DD) for an all-day event'
        : 'Must be a date and time with an offset, e.g. 2026-12-15T09:00:00-07:00',
    });
    return undefined;
  }
  return result.data;
}

/**
 * Options for {@link eventInputSchema}.
 *
 * @public
 */
export interface EventInputSchemaOptions {
  /**
   * The category IDs from `calendar.categories`. When given, an event's
   * category must be one of them; when left out, any category is accepted.
   */
  categories?: string[];
}

/**
 * A validated event, as produced by {@link eventInputSchema}.
 *
 * @public
 */
export interface ParsedEventInput {
  title: string;
  /** Markdown; empty if there is none. */
  description: string;
  allDay: boolean;
  /**
   * For an all-day event, the first day (`YYYY-MM-DD`); otherwise the start
   * in UTC (`2026-12-15T16:00:00.000Z`).
   */
  start: string;
  /** Like `start`. For an all-day event, the day after the last day. */
  end: string;
  timeZone: string;
  rrule: string | null;
  location: string | null;
  url: string | null;
  category: string | null;
  ownerRef: string | null;
  entityRefs: string[];
}

/**
 * Validates and normalises an event sent to the API.
 *
 * Timed events have `start` and `end` with an offset and are stored in UTC;
 * `timeZone` says which zone the event, and its recurrence, follows. All-day
 * events have dates, and an exclusive `end`: a one-day event on 15 December
 * has `start: 2026-12-15` and `end: 2026-12-16`.
 *
 * @public
 */
export function eventInputSchema(
  options: EventInputSchemaOptions = {},
): z.ZodType<ParsedEventInput, unknown> {
  const categories = options.categories;
  return z
    .object({
      title: z.string().trim().min(1).max(MAX_EVENT_TITLE_LENGTH),
      description: z
        .string()
        .max(MAX_EVENT_DESCRIPTION_LENGTH)
        .nullish()
        .transform(value => value ?? ''),
      allDay: z.boolean().default(false),
      start: z.string(),
      end: z.string(),
      timeZone: timeZoneSchema,
      rrule: recurrenceRuleSchema.nullish().transform(value => value ?? null),
      location: optionalText(MAX_EVENT_LOCATION_LENGTH),
      url: urlSchema.nullish().transform(value => value || null),
      category: z
        .string()
        .trim()
        .max(MAX_EVENT_CATEGORY_LENGTH)
        .nullish()
        .transform(value => value || null)
        .refine(value => !value || !categories || categories.includes(value), {
          message: `Must be one of the configured categories: ${(
            categories ?? []
          ).join(', ')}`,
        }),
      ownerRef: ownerRefSchema.nullish().transform(value => value ?? null),
      entityRefs: z
        .array(entityRefSchema)
        .max(MAX_EVENT_ENTITY_REFS)
        .default([])
        .transform(refs => [...new Set(refs)]),
    })
    .transform((input, ctx) => {
      const start = parseEventTime(input.start, input.allDay, 'start', ctx);
      const end = parseEventTime(input.end, input.allDay, 'end', ctx);
      if (start === undefined || end === undefined) {
        return z.NEVER;
      }
      // Both are dates or both are UTC ISO strings, so they sort as text.
      if (end <= start) {
        ctx.addIssue({
          code: 'custom',
          path: ['end'],
          message: input.allDay
            ? 'Must be after start (the end of an all-day event is the day after its last day)'
            : 'Must be after start',
        });
        return z.NEVER;
      }
      return { ...input, start, end };
    });
}

/**
 * Changes to a single occurrence of a recurring event.
 *
 * @public
 */
export interface ParsedOccurrenceOverrides {
  title?: string;
  description?: string;
  start?: string;
  end?: string;
  location?: string | null;
  url?: string | null;
}

/**
 * A validated change to one occurrence, as produced by
 * {@link occurrenceExceptionInputSchema}.
 *
 * @public
 */
export interface ParsedOccurrenceExceptionInput {
  /** Which occurrence: its start as the series would have it. */
  originalStart: string;
  cancelled: boolean;
  overrides: ParsedOccurrenceOverrides | null;
}

/**
 * Validates a change to one occurrence of a recurring event: either
 * `cancelled: true`, or `overrides` for some of its fields. Start and end are
 * dates for all-day events and instants otherwise, like the event's own.
 *
 * @public
 */
export function occurrenceExceptionInputSchema(
  allDay: boolean,
): z.ZodType<ParsedOccurrenceExceptionInput, unknown> {
  return z
    .object({
      originalStart: z.string(),
      cancelled: z.boolean().default(false),
      overrides: z
        .object({
          title: z
            .string()
            .trim()
            .min(1)
            .max(MAX_EVENT_TITLE_LENGTH)
            .optional(),
          description: z.string().max(MAX_EVENT_DESCRIPTION_LENGTH).optional(),
          start: z.string().optional(),
          end: z.string().optional(),
          location: optionalText(MAX_EVENT_LOCATION_LENGTH).optional(),
          url: urlSchema
            .nullish()
            .transform(value => value || null)
            .optional(),
        })
        .strict()
        .nullish(),
    })
    .transform((input, ctx) => {
      const originalStart = parseEventTime(
        input.originalStart,
        allDay,
        'originalStart',
        ctx,
      );
      if (originalStart === undefined) {
        return z.NEVER;
      }
      if (input.cancelled) {
        if (input.overrides) {
          ctx.addIssue({
            code: 'custom',
            path: ['overrides'],
            message: 'A cancelled occurrence cannot have overrides',
          });
          return z.NEVER;
        }
        return { originalStart, cancelled: true, overrides: null };
      }

      const overrides = Object.fromEntries(
        Object.entries(input.overrides ?? {}).filter(
          ([, value]) => value !== undefined,
        ),
      ) as ParsedOccurrenceOverrides;
      if (Object.keys(overrides).length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['overrides'],
          message: 'Give overrides, or set cancelled',
        });
        return z.NEVER;
      }
      if ((overrides.start === undefined) !== (overrides.end === undefined)) {
        ctx.addIssue({
          code: 'custom',
          path: ['overrides'],
          message: 'Override start and end together',
        });
        return z.NEVER;
      }
      if (overrides.start !== undefined && overrides.end !== undefined) {
        const start = parseEventTime(
          overrides.start,
          allDay,
          'overrides.start',
          ctx,
        );
        const end = parseEventTime(overrides.end, allDay, 'overrides.end', ctx);
        if (start === undefined || end === undefined) {
          return z.NEVER;
        }
        if (end <= start) {
          ctx.addIssue({
            code: 'custom',
            path: ['overrides', 'end'],
            message: 'Must be after start',
          });
          return z.NEVER;
        }
        overrides.start = start;
        overrides.end = end;
      }
      return { originalStart, cancelled: false, overrides };
    });
}

/**
 * A validated request for the occurrences in a range, as produced by
 * {@link occurrenceRangeSchema}.
 *
 * @public
 */
export interface ParsedOccurrenceRange {
  from: Date;
  to: Date;
  category?: string;
  entityRef?: string;
}

/**
 * Validates a request for the occurrences between `from` (inclusive) and
 * `to` (exclusive), both instants with an offset, at most
 * `MAX_OCCURRENCE_RANGE_DAYS` apart.
 *
 * @public
 */
export const occurrenceRangeSchema: z.ZodType<ParsedOccurrenceRange, unknown> =
  z
    .object({
      from: instantSchema,
      to: instantSchema,
      category: z.string().max(MAX_EVENT_CATEGORY_LENGTH).optional(),
      entityRef: entityRefSchema.optional(),
    })
    .transform((input, ctx) => {
      const from = new Date(input.from);
      const to = new Date(input.to);
      if (to <= from) {
        ctx.addIssue({
          code: 'custom',
          path: ['to'],
          message: 'Must be after from',
        });
        return z.NEVER;
      }
      if (to.getTime() - from.getTime() > MAX_OCCURRENCE_RANGE_DAYS * DAY_MS) {
        ctx.addIssue({
          code: 'custom',
          path: ['to'],
          message: `The range may cover at most ${MAX_OCCURRENCE_RANGE_DAYS} days`,
        });
        return z.NEVER;
      }
      return {
        from,
        to,
        ...(input.category ? { category: input.category } : {}),
        ...(input.entityRef ? { entityRef: input.entityRef } : {}),
      };
    });
