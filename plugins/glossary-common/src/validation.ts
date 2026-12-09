import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { z } from 'zod';
import {
  MAX_ALIASES_PER_TERM,
  MAX_ALIAS_LENGTH,
  MAX_RELATED_TERMS,
  MAX_TERM_DEFINITION_LENGTH,
  MAX_TERM_NAME_LENGTH,
} from './constants';
import { normalizeTermName } from './normalize';

/**
 * A reference to a user or group entity, normalised to
 * `kind:namespace/name` in lower case. The namespace defaults to `default`.
 *
 * @public
 */
export const termOwnerRefSchema = z.string().transform((value, ctx) => {
  let ref: string;
  try {
    ref = stringifyEntityRef(parseEntityRef(value));
  } catch (error) {
    ctx.addIssue({
      code: 'custom',
      message: `Invalid entity reference: ${(error as Error).message}`,
    });
    return z.NEVER;
  }
  if (!ref.startsWith('user:') && !ref.startsWith('group:')) {
    ctx.addIssue({
      code: 'custom',
      message: 'Must be a reference to a user or group entity',
    });
    return z.NEVER;
  }
  return ref;
});

const nameSchema = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .refine(value => normalizeTermName(value) !== '', {
      message: 'Must contain at least one letter or digit',
    });

/**
 * The kind of an alias: `synonym` for another name for the term, `acronym`
 * for an abbreviation or initialism.
 *
 * @public
 */
export const termAliasKindSchema = z.enum(['synonym', 'acronym']);

/**
 * An alternative name for a term.
 *
 * @public
 */
export const termAliasSchema = z.strictObject({
  alias: nameSchema(MAX_ALIAS_LENGTH),
  kind: termAliasKindSchema,
});

/**
 * Validates the editable content of a term: the body of a create or update,
 * the proposal in a change request, and a revision snapshot. Matches the
 * OpenAPI `TermInput` schema and adds the rules it cannot express:
 *
 * - The name and aliases are trimmed and must each contain a letter or
 *   digit.
 * - No alias may match the name or another alias after
 *   {@link normalizeTermName}.
 * - Related term IDs are lower-cased and must be unique.
 * - The definition must not be blank.
 * - The owner is normalised to a `user:` or `group:` entity reference.
 *
 * Uniqueness against other terms, and that related terms exist and are not
 * the term itself, are checked by the backend.
 *
 * @public
 */
export const termInputSchema = z
  .strictObject({
    name: nameSchema(MAX_TERM_NAME_LENGTH),
    definition: z
      .string()
      .max(MAX_TERM_DEFINITION_LENGTH)
      .refine(value => value.trim() !== '', {
        message: 'Definition must not be blank',
      }),
    aliases: z.array(termAliasSchema).max(MAX_ALIASES_PER_TERM).default([]),
    relatedTermIds: z
      .array(z.uuid().transform(id => id.toLowerCase()))
      .max(MAX_RELATED_TERMS)
      .default([]),
    ownerRef: termOwnerRefSchema,
  })
  .superRefine((input, ctx) => {
    const seen = new Set([normalizeTermName(input.name)]);
    input.aliases.forEach(({ alias }, index) => {
      const normalized = normalizeTermName(alias);
      if (seen.has(normalized)) {
        ctx.addIssue({
          code: 'custom',
          path: ['aliases', index, 'alias'],
          message: `Alias "${alias}" is the same as the term name or another alias`,
        });
      }
      seen.add(normalized);
    });

    const relatedIds = new Set<string>();
    input.relatedTermIds.forEach((id, index) => {
      if (relatedIds.has(id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['relatedTermIds', index],
          message: `Related term ${id} is listed more than once`,
        });
      }
      relatedIds.add(id);
    });
  });

/**
 * Term content as accepted by {@link termInputSchema}, before defaults and
 * normalisation are applied.
 *
 * @public
 */
export type TermInputValues = z.input<typeof termInputSchema>;

/**
 * Term content after validation by {@link termInputSchema}.
 *
 * @public
 */
export type ValidatedTermInput = z.output<typeof termInputSchema>;
