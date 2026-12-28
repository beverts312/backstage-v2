import { PermissionCriteria } from '@backstage/plugin-permission-common';
import {
  createConditionExports,
  createPermissionResourceRef,
  createPermissionRule,
} from '@backstage/plugin-permission-node';
import {
  SECURITY_ENTITY_RESOURCE_TYPE,
  SECURITY_PLUGIN_ID,
} from '@beverts312/backstage-plugin-security-common';
import { z } from 'zod';

/**
 * A catalog entity as permission rules see it.
 *
 * @public
 */
export type SecurityEntity = {
  entityRef: string;
  /** The entity's owners in the catalog. */
  ownerRefs: string[];
};

/**
 * A database filter on entities, produced from a permission condition.
 *
 * @public
 */
export type SecurityEntityFilter = { rule: 'entityOwner'; claims: string[] };

/**
 * Which entities a caller may see the findings of, or everything.
 */
export type SecurityEntityAccess =
  | 'all'
  | PermissionCriteria<SecurityEntityFilter>;

/**
 * The permission resource type for a catalog entity and what is recorded about
 * it.
 *
 * @public
 */
export const securityEntityPermissionResourceRef = createPermissionResourceRef<
  SecurityEntity,
  SecurityEntityFilter
>().with({
  pluginId: SECURITY_PLUGIN_ID,
  resourceType: SECURITY_ENTITY_RESOURCE_TYPE,
});

const lower = (refs: string[]) => refs.map(ref => ref.toLowerCase());

/**
 * Allows catalog entities owned by one of the claims.
 *
 * @public
 */
export const isEntityOwner = createPermissionRule({
  name: 'IS_ENTITY_OWNER',
  description: 'Allow catalog entities owned by one of the given entities',
  resourceRef: securityEntityPermissionResourceRef,
  paramsSchema: z.object({
    claims: z
      .array(z.string())
      .describe('Entity refs, such as the user and their groups'),
  }),
  apply: (entity, { claims }) => {
    const owners = lower(entity.ownerRefs);
    return lower(claims).some(claim => owners.includes(claim));
  },
  toQuery: ({ claims }) => ({ rule: 'entityOwner', claims: lower(claims) }),
});

/**
 * The permission rules for what is recorded about entities.
 *
 * @public
 */
export const securityEntityRules = { isEntityOwner };

const { conditions, createConditionalDecision } = createConditionExports({
  resourceRef: securityEntityPermissionResourceRef,
  rules: securityEntityRules,
});

/**
 * Conditions for entity permissions, for use in a permission policy.
 *
 * @public
 */
export const securityEntityConditions = conditions;

/**
 * Builds a conditional decision for an entity permission.
 *
 * @public
 */
export const createSecurityEntityConditionalDecision =
  createConditionalDecision;
