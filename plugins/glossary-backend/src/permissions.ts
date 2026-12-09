import { PermissionCriteria } from '@backstage/plugin-permission-common';
import {
  createConditionExports,
  createPermissionResourceRef,
  createPermissionRule,
} from '@backstage/plugin-permission-node';
import {
  GLOSSARY_PLUGIN_ID,
  GLOSSARY_TERM_RESOURCE_TYPE,
  GlossaryTerm,
} from '@beverts312/backstage-plugin-glossary-common';
import { z } from 'zod';

/**
 * A database filter on glossary terms, produced from a permission
 * condition: the term's column must hold one of the values.
 *
 * @public
 */
export type GlossaryTermFilter = {
  property: 'owner_ref';
  values: string[];
};

/**
 * Which terms a caller may act on: all of them, none of them, or those that
 * match the criteria.
 *
 * @public
 */
export type GlossaryTermAccess =
  | 'all'
  | 'none'
  | PermissionCriteria<GlossaryTermFilter>;

/**
 * The permission resource type for glossary terms.
 *
 * @public
 */
export const glossaryTermPermissionResourceRef = createPermissionResourceRef<
  GlossaryTerm,
  GlossaryTermFilter
>().with({
  pluginId: GLOSSARY_PLUGIN_ID,
  resourceType: GLOSSARY_TERM_RESOURCE_TYPE,
});

/**
 * Allows a term owned by one of the given entity refs.
 *
 * @public
 */
export const isTermOwner = createPermissionRule({
  name: 'IS_TERM_OWNER',
  description: 'Allow terms owned by one of the given entities',
  resourceRef: glossaryTermPermissionResourceRef,
  paramsSchema: z.object({
    claims: z
      .array(z.string())
      .describe(
        'Entity refs, such as the user and their groups, that may own the term',
      ),
  }),
  apply: (term, { claims }) =>
    claims.map(c => c.toLowerCase()).includes(term.ownerRef.toLowerCase()),
  toQuery: ({ claims }) => ({
    property: 'owner_ref',
    values: claims.map(c => c.toLowerCase()),
  }),
});

/**
 * The permission rules for glossary terms.
 *
 * @public
 */
export const glossaryTermRules = { isTermOwner };

const { conditions, createConditionalDecision } = createConditionExports({
  resourceRef: glossaryTermPermissionResourceRef,
  rules: glossaryTermRules,
});

/**
 * Conditions for glossary term permissions, for use in a permission policy.
 *
 * @public
 */
export const glossaryTermConditions = conditions;

/**
 * Builds a conditional decision for a glossary term permission.
 *
 * @public
 */
export const createGlossaryTermConditionalDecision = createConditionalDecision;
