import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { z } from 'zod';
import {
  COLLEAGUE_TYPES,
  MEETING_TYPES,
  RELATIONSHIP_INVERSES,
  RELATIONSHIP_TYPES_WITH_END,
} from './constants';
import { isEndBeforeStart, isSameCompany } from './relationship';
import { ColleagueDetail, PersonCompany, RelationshipType } from './types';

// None of the messages repeat a value, as errors are logged.

export const text = z
  .string({ error: 'Must be text. Put numbers in quotes' })
  .trim()
  .min(1, 'Must not be empty');

/** Whether it is `YYYY-MM-DD` or `MM-DD`, and in the calendar. */
function isBirthday(value: string): boolean {
  const match = value.match(/^(?:(\d{4})-)?(\d{2})-(\d{2})$/);
  if (!match) {
    return false;
  }
  // Without a year, 29 February is fine, as in 2000.
  const [year, month, day] = [match[1] ?? '2000', match[2], match[3]];
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  // A day too many, such as 31 April, would become one in the next month.
  return !isNaN(date.getTime()) && date.getUTCDate() === Number(day);
}

/** Whether it is `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, and in the calendar. */
const isPartialDate = (value: string) =>
  /^\d{4}(-\d{2}){0,2}$/.test(value) &&
  isBirthday(`${value}-01-01`.slice(0, 10));

const partialDate = text.refine(
  isPartialDate,
  "Must be a date as '2015', '2015-06' or '2015-06-20'",
);

const isUnique = (values: string[]) => new Set(values).size === values.length;

/** Strict, so a misspelled field is an error rather than ignored. */
export const detailsSchema = z.strictObject({
  birthday: text
    .refine(isBirthday, "Must be a date as '1990-06-14', or '06-14'")
    .optional(),
  location: text.optional(),
  company: text.optional(),
  title: text.optional(),
  phones: z
    .array(
      z.strictObject({
        label: text.optional(),
        number: text.regex(
          /^\+?[\d\s().-]*\d[\d\s().-]*$/,
          'Must be a phone number',
        ),
      }),
    )
    .default([]),
  usernames: z
    .array(
      text.regex(
        /^[\p{L}\p{N}_.][\p{L}\p{N}_.-]*$/u,
        'Must be a username, without @ or a URL',
      ),
    )
    .refine(isUnique, 'Must not have the same username twice')
    .default([]),
});

/** Without a namespace it is `default`, as people are in one that is hidden. */
const company = text.transform((value, ctx) => {
  try {
    const ref = parseEntityRef(value, { defaultKind: 'company' });
    if (ref.kind.toLowerCase() === 'company') {
      return stringifyEntityRef(ref);
    }
  } catch {
    // The same message, as the error has the value.
  }
  ctx.addIssue({
    code: 'custom',
    message: 'Must be a company, as company:default/example',
  });
  return z.NEVER;
});

const period = { start: partialDate.optional(), end: partialDate.optional() };
const END_BEFORE_START = {
  path: ['end'],
  message: 'Must not be before the start',
};
const hasNoCopies = (list: (PersonCompany | ColleagueDetail)[]) =>
  list.every(
    (item, index) => list.findIndex(o => isSameCompany(o, item)) === index,
  );
const COPY = 'Must not have the same company, with the same dates, twice';

/** Someone can have been at the same company more than once. */
export const companiesSchema = z
  .array(
    z
      .strictObject({ company, ...period })
      .refine(item => !isEndBeforeStart(item), END_BEFORE_START),
  )
  .refine(hasNoCopies, COPY)
  .default([]);

const colleagueDetailsSchema = z
  .array(
    z
      .strictObject({
        company,
        type: z.enum(COLLEAGUE_TYPES, {
          error: `Must be one of ${COLLEAGUE_TYPES.join(', ')}`,
        }),
        ...period,
      })
      .refine(item => !isEndBeforeStart(item), END_BEFORE_START),
  )
  .min(1, 'Must not be empty. Leave it out instead')
  .refine(hasNoCopies, COPY);

/** The `spec` of a company. */
export const companySchema = z.strictObject({ type: text.optional() });

const types = Object.keys(RELATIONSHIP_INVERSES) as RelationshipType[];

/** @param namespace - The entity's own, for refs that don't have one. */
export function createRelationshipsSchema(namespace: string) {
  const target = text.transform((value, ctx) => {
    try {
      const ref = parseEntityRef(value, {
        defaultKind: 'user',
        defaultNamespace: namespace,
      });
      if (ref.kind.toLowerCase() === 'user') {
        return stringifyEntityRef(ref);
      }
    } catch {
      // The same message, as the error has the value.
    }
    ctx.addIssue({
      code: 'custom',
      message: 'Must be a user, as user:people/jane-example',
    });
    return z.NEVER;
  });

  return z
    .array(
      z
        .strictObject({
          type: z.enum(types, { error: `Must be one of ${types.join(', ')}` }),
          target,
          label: text.optional(),
          ...period,
          details: colleagueDetailsSchema.optional(),
          met: z
            .enum(MEETING_TYPES, {
              error: `Must be one of ${MEETING_TYPES.join(', ')}`,
            })
            .optional(),
          metThrough: target.optional(),
          service: text.optional(),
        })
        .refine(
          ({ type, service }) =>
            type === 'service-provider' || type === 'client' || !service,
          {
            path: ['service'],
            message: 'Is only allowed for the types service-provider, client',
          },
        )
        .refine(({ type, met }) => type === 'friend' || !met, {
          path: ['met'],
          message: 'Is only allowed for the type friend',
        })
        .refine(({ met, metThrough }) => met === 'friend' || !metThrough, {
          path: ['metThrough'],
          message: 'Is only allowed if met is friend',
        })
        .refine(r => !r.metThrough || r.metThrough !== r.target, {
          path: ['metThrough'],
          message: 'Must be someone else',
        })
        .refine(({ type, details }) => type === 'colleague' || !details, {
          path: ['details'],
          message: 'Is only allowed for the type colleague',
        })
        .refine(({ type, label }) => (type === 'other') === Boolean(label), {
          path: ['label'],
          message: 'Is required for the type other, and only allowed there',
        })
        .refine(
          ({ type, end }) => !end || RELATIONSHIP_TYPES_WITH_END.includes(type),
          {
            path: ['end'],
            message: `Is only allowed for the type ${RELATIONSHIP_TYPES_WITH_END.join(
              ', ',
            )}`,
          },
        )
        .refine(
          relationship => !isEndBeforeStart(relationship),
          END_BEFORE_START,
        ),
    )
    .refine(
      list => isUnique(list.map(r => `${r.type} ${r.target}`)),
      'Must not have the same relationship twice',
    )
    .default([]);
}
