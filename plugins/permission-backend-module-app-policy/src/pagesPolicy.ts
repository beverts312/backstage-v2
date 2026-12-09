import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
  isResourcePermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import {
  PAGES_PAGE_RESOURCE_TYPE,
  pagesPageCreatePermission,
  pagesPageReadPermission,
  pagesPageUpdatePermission,
} from '@beverts312/backstage-plugin-pages-common';
import {
  createPageConditionalDecision,
  pageConditions,
} from '@beverts312/backstage-plugin-pages-backend';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The pages rules, for a page:
 *
 * - read: its owner, an owner of its catalog entity, anyone granted at least
 *   `viewer`, or anyone once it is published and public;
 * - update: its owner, an owner of its entity, or anyone granted at least
 *   `editor`;
 * - publish, delete and manageAccess: its owner, an owner of its entity, or
 *   anyone granted `admin`;
 * - create: any signed-in user.
 *
 * Members of `pages.admins` may do anything. Backend services may read pages,
 * so that search can index them, but not change them.
 */
export async function pagesPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (!context.user) {
    return isPermission(permission, pagesPageReadPermission) ? allow : deny;
  }
  if (await context.isAdmin('pages')) {
    return allow;
  }
  if (isPermission(permission, pagesPageCreatePermission)) {
    return allow;
  }
  if (!isResourcePermission(permission, PAGES_PAGE_RESOURCE_TYPE)) {
    return deny;
  }

  const claims = await context.ownershipEntityRefs();
  const isOwner = pageConditions.isOwner({ claims });
  const isEntityOwner = pageConditions.isEntityOwner({ claims });

  if (isPermission(permission, pagesPageReadPermission)) {
    return createPageConditionalDecision(permission, {
      anyOf: [
        isOwner,
        isEntityOwner,
        pageConditions.hasGrant({ claims, minRole: 'viewer' }),
        { allOf: [pageConditions.isPublished(), pageConditions.isPublic()] },
      ],
    });
  }
  const minRole = isPermission(permission, pagesPageUpdatePermission)
    ? 'editor'
    : 'admin';
  return createPageConditionalDecision(permission, {
    anyOf: [
      isOwner,
      isEntityOwner,
      pageConditions.hasGrant({ claims, minRole }),
    ],
  });
}
