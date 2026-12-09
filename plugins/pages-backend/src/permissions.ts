import { PermissionCriteria } from '@backstage/plugin-permission-common';
import {
  createConditionExports,
  createPermissionResourceRef,
  createPermissionRule,
} from '@backstage/plugin-permission-node';
import {
  PAGES_PAGE_RESOURCE_TYPE,
  PAGES_PLUGIN_ID,
  Page,
  PageGrant,
  isRoleAtLeast,
  pageGrantRoleSchema,
} from '@beverts312/backstage-plugin-pages-common';
import { z } from 'zod';

/**
 * A page as permission rules see it: its metadata, its grants and the
 * owners of the catalog entity it is attached to.
 *
 * @public
 */
export type PageResource = Page & {
  grants: PageGrant[];
  /** Owners of the page's catalog entity, empty if it has none. */
  entityOwnerRefs: string[];
};

/**
 * A database filter on pages, produced from a permission condition.
 *
 * @public
 */
export type PageFilter =
  | { rule: 'owner'; claims: string[] }
  | { rule: 'entityOwner'; claims: string[] }
  | {
      rule: 'grant';
      claims: string[];
      minRole: z.infer<typeof pageGrantRoleSchema>;
    }
  | { rule: 'published' }
  | { rule: 'public' };

/**
 * Which pages a caller may act on: all of them, none of them, or those that
 * match the criteria.
 *
 * @public
 */
export type PageAccess = 'all' | 'none' | PermissionCriteria<PageFilter>;

/**
 * The permission resource type for pages.
 *
 * @public
 */
export const pagePermissionResourceRef = createPermissionResourceRef<
  PageResource,
  PageFilter
>().with({
  pluginId: PAGES_PLUGIN_ID,
  resourceType: PAGES_PAGE_RESOURCE_TYPE,
});

const claimsSchema = z
  .array(z.string())
  .describe('Entity refs, such as the user and their groups');

const lower = (refs: string[]) => refs.map(ref => ref.toLowerCase());

function matches(claims: string[], ref: string) {
  return lower(claims).includes(ref.toLowerCase());
}

/**
 * Allows pages owned by one of the claims.
 *
 * @public
 */
export const isOwner = createPermissionRule({
  name: 'IS_OWNER',
  description: 'Allow pages owned by one of the given entities',
  resourceRef: pagePermissionResourceRef,
  paramsSchema: z.object({ claims: claimsSchema }),
  apply: (page, { claims }) => matches(claims, page.ownerRef),
  toQuery: ({ claims }) => ({ rule: 'owner', claims: lower(claims) }),
});

/**
 * Allows pages attached to a catalog entity owned by one of the claims.
 *
 * @public
 */
export const isEntityOwner = createPermissionRule({
  name: 'IS_ENTITY_OWNER',
  description:
    'Allow pages attached to a catalog entity owned by one of the given entities',
  resourceRef: pagePermissionResourceRef,
  paramsSchema: z.object({ claims: claimsSchema }),
  apply: (page, { claims }) =>
    page.entityOwnerRefs.some(ref => matches(claims, ref)),
  toQuery: ({ claims }) => ({ rule: 'entityOwner', claims: lower(claims) }),
});

/**
 * Allows pages that grant one of the claims at least the given role.
 *
 * @public
 */
export const hasGrant = createPermissionRule({
  name: 'HAS_GRANT',
  description:
    'Allow pages that grant one of the given entities at least the given role',
  resourceRef: pagePermissionResourceRef,
  paramsSchema: z.object({
    claims: claimsSchema,
    minRole: pageGrantRoleSchema.describe('The weakest role that is enough'),
  }),
  apply: (page, { claims, minRole }) =>
    page.grants.some(
      grant =>
        matches(claims, grant.principalRef) &&
        isRoleAtLeast(grant.role, minRole),
    ),
  toQuery: ({ claims, minRole }) => ({
    rule: 'grant',
    claims: lower(claims),
    minRole,
  }),
});

/**
 * Allows pages that have a published revision.
 *
 * @public
 */
export const isPublished = createPermissionRule({
  name: 'IS_PUBLISHED',
  description: 'Allow pages that have a published revision',
  resourceRef: pagePermissionResourceRef,
  apply: page => page.publishedRevisionId !== null,
  toQuery: () => ({ rule: 'published' as const }),
});

/**
 * Allows pages whose visibility is `public`.
 *
 * @public
 */
export const isPublic = createPermissionRule({
  name: 'IS_PUBLIC',
  description: 'Allow pages whose visibility is public',
  resourceRef: pagePermissionResourceRef,
  apply: page => page.visibility === 'public',
  toQuery: () => ({ rule: 'public' as const }),
});

/**
 * The permission rules for pages.
 *
 * @public
 */
export const pageRules = {
  isOwner,
  isEntityOwner,
  hasGrant,
  isPublished,
  isPublic,
};

const { conditions, createConditionalDecision } = createConditionExports({
  resourceRef: pagePermissionResourceRef,
  rules: pageRules,
});

/**
 * Conditions for page permissions, for use in a permission policy.
 *
 * @public
 */
export const pageConditions = conditions;

/**
 * Builds a conditional decision for a page permission.
 *
 * @public
 */
export const createPageConditionalDecision = createConditionalDecision;

/** Pages allowed by both accesses. */
export function bothAccess(a: PageAccess, b: PageAccess): PageAccess {
  if (a === 'none' || b === 'none') return 'none';
  if (a === 'all') return b;
  if (b === 'all') return a;
  return { allOf: [a, b] };
}

/** Pages allowed by either access. */
export function eitherAccess(a: PageAccess, b: PageAccess): PageAccess {
  if (a === 'all' || b === 'all') return 'all';
  if (a === 'none') return b;
  if (b === 'none') return a;
  return { anyOf: [a, b] };
}
