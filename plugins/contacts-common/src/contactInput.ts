import { stringifyEntityRef } from '@backstage/catalog-model';
import { z } from 'zod';
import { CONTACTS_NAMESPACE } from './constants';
import { createRelationshipsSchema, detailsSchema, text } from './schemas';
import { PersonDetails, Relationship } from './types';

/** A social profile of a contact, which is a link in the entity. @public */
export interface SocialProfile {
  title: string;
  url: string;
}

/** What can be changed of a contact. @public */
export interface ContactInput {
  displayName: string;
  email?: string;
  details: PersonDetails;
  profiles: SocialProfile[];
  relationships: Relationship[];
}

const contactInputSchema = z.strictObject({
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
  relationships: createRelationshipsSchema(CONTACTS_NAMESPACE),
});

/** One thing that is wrong with a contact. @public */
export interface ContactProblem {
  /** Such as `details.phones.0.number`. */
  path: string;
  /** Doesn't repeat the value. */
  message: string;
}

/** The result of {@link parseContactInput}. @public */
export type ContactInputResult =
  | { success: true; data: ContactInput }
  | { success: false; problems: ContactProblem[] };

/**
 * Checks what someone filled in for a contact, with the same rules as the
 * catalog.
 *
 * @param name - The contact's own.
 * @public
 */
export function parseContactInput(
  input: unknown,
  name: string,
): ContactInputResult {
  const { success, data, error } = contactInputSchema.safeParse(input);
  if (!success) {
    return {
      success,
      problems: error.issues.map(({ path, message }) => ({
        path: path.map(String).join('.'),
        message,
      })),
    };
  }
  const self = getContactRef(name);
  const index = data.relationships.findIndex(({ target }) => target === self);
  return index < 0
    ? { success, data }
    : {
        success: false,
        problems: [
          {
            path: `relationships.${index}.target`,
            message: 'Must be someone else',
          },
        ],
      };
}

/** The entity ref of a contact. @public */
export function getContactRef(name: string): string {
  return stringifyEntityRef({
    kind: 'User',
    namespace: CONTACTS_NAMESPACE,
    name,
  });
}

const MAX_NAME_LENGTH = 63;

/**
 * Whether it can be the name of a new contact. It is also the name of a file, so
 * it has no slashes.
 *
 * @public
 */
export function isContactName(name: string): boolean {
  return (
    name.length <= MAX_NAME_LENGTH &&
    /^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/.test(name)
  );
}

/**
 * A name for a contact from what they are called: `zoe-obrien` for Zoë O'Brien.
 * Empty if it has no letters that a name can have.
 *
 * @public
 */
export function toContactName(displayName: string): string {
  return displayName
    .normalize('NFKD')
    .replace(/[\p{M}'’]/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_NAME_LENGTH)
    .replace(/^-|-$/g, '');
}
