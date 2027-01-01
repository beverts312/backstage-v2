import { stringifyEntityRef } from '@backstage/catalog-model';
import { z } from 'zod';
import { PEOPLE_NAMESPACE } from './constants';
import {
  companiesSchema,
  createRelationshipsSchema,
  detailsSchema,
  text,
} from './schemas';
import { PersonCompany, PersonDetails, Relationship } from './types';

/** A social profile of a person, which is a link in the entity. @public */
export interface SocialProfile {
  title: string;
  url: string;
}

/** What can be changed of a person. @public */
export interface PersonInput {
  displayName: string;
  email?: string;
  details: PersonDetails;
  profiles: SocialProfile[];
  companies: PersonCompany[];
  relationships: Relationship[];
}

const personInputSchema = z.strictObject({
  displayName: text,
  email: text.regex(/^[^\s@]+@[^\s@]+$/, 'Must be an email address').optional(),
  details: detailsSchema,
  profiles: z
    .array(
      z.strictObject({
        title: text,
        url: text.refine(
          url => /^https?:\/\//i.test(url) && URL.canParse(url),
          'Must be a link that starts with https://',
        ),
      }),
    )
    .default([]),
  companies: companiesSchema,
  relationships: createRelationshipsSchema(PEOPLE_NAMESPACE),
});

/** One thing that is wrong with a person. @public */
export interface PersonProblem {
  /** Such as `details.phones.0.number`. */
  path: string;
  /** Doesn't repeat the value. */
  message: string;
}

/** The result of {@link parsePersonInput}. @public */
export type PersonInputResult =
  | { success: true; data: PersonInput }
  | { success: false; problems: PersonProblem[] };

/**
 * Checks what someone filled in for a person, with the same rules as the
 * catalog.
 *
 * @param name - The person's own.
 * @public
 */
export function parsePersonInput(
  input: unknown,
  name: string,
): PersonInputResult {
  const { success, data, error } = personInputSchema.safeParse(input);
  if (!success) {
    return {
      success,
      problems: error.issues.map(({ path, message }) => ({
        path: path.map(String).join('.'),
        message,
      })),
    };
  }
  const self = getPersonRef(name);
  const problems = data.relationships.flatMap((relationship, index) =>
    (['target', 'metThrough'] as const)
      .filter(key => relationship[key] === self)
      .map(key => ({
        path: `relationships.${index}.${key}`,
        message: 'Must be someone else',
      })),
  );
  return problems.length === 0
    ? { success, data }
    : { success: false, problems };
}

/** The entity ref of a person. @public */
export function getPersonRef(name: string): string {
  return stringifyEntityRef({
    kind: 'User',
    namespace: PEOPLE_NAMESPACE,
    name,
  });
}

const MAX_NAME_LENGTH = 63;

/**
 * Whether it can be the name of a new person. It is also the name of a file, so
 * it has no slashes.
 *
 * @public
 */
export function isPersonName(name: string): boolean {
  return (
    name.length <= MAX_NAME_LENGTH &&
    /^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/.test(name)
  );
}

/**
 * A name for a person from what they are called: `zoe-obrien` for Zoë O'Brien.
 * Empty if it has no letters that a name can have.
 *
 * @public
 */
export function toPersonName(displayName: string): string {
  return displayName
    .normalize('NFKD')
    .replace(/[\p{M}'’]/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_NAME_LENGTH)
    .replace(/^-|-$/g, '');
}
