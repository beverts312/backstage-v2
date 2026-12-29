import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
  isResourcePermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import {
  catalogConditions,
  createCatalogConditionalDecision,
} from '@backstage/plugin-catalog-backend/alpha';
import {
  RESOURCE_TYPE_CATALOG_ENTITY,
  catalogEntityCreatePermission,
  catalogEntityReadPermission,
  catalogLocationDeletePermission,
  catalogLocationReadPermission,
} from '@backstage/plugin-catalog-common/alpha';
import { templateDryRunPermission } from '@backstage/plugin-scaffolder-common/alpha';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/** The catalog namespace that contacts are in. Nothing else belongs there. */
const CONTACTS_NAMESPACE = 'contacts';

/**
 * The rules for what the contacts plugin adds: only members of
 * `contacts.admins` may change contacts, or search for their profiles.
 */
export async function contactsPolicy(
  _request: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  return (await context.isAdmin('contacts')) ? allow : deny;
}

/**
 * The catalog's rules, which hide contacts:
 *
 * - members of `contacts.admins` may do anything;
 * - members of `contacts.readers` may too, except refresh or delete contacts;
 * - anyone else may do anything with entities that aren't contacts, except what
 *   makes the backend read a URL of their choice. It would read the files of
 *   contacts for them, as it has access to the catalog repo.
 */
export async function catalogPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (await context.isAdmin('contacts')) {
    return allow;
  }
  const isReader = await context.isReader('contacts');
  if (isResourcePermission(permission, RESOURCE_TYPE_CATALOG_ENTITY)) {
    if (isReader && isPermission(permission, catalogEntityReadPermission)) {
      return allow;
    }
    return createCatalogConditionalDecision(permission, {
      not: catalogConditions.hasMetadata({
        key: 'namespace',
        value: CONTACTS_NAMESPACE,
      }),
    });
  }
  // A list of what is safe, so that new permissions are denied until checked.
  const isSafe = [
    catalogEntityCreatePermission,
    catalogLocationReadPermission,
    catalogLocationDeletePermission,
  ].some(safe => isPermission(permission, safe));
  return isReader || isSafe ? allow : deny;
}

/**
 * The scaffolder's rules: everything is allowed, except that only those who may
 * see contacts may dry-run a template. It can be any template, so it can fetch
 * the files of contacts, and the result has what was fetched.
 */
export async function scaffolderPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (!isPermission(permission, templateDryRunPermission)) {
    return allow;
  }
  const mayRead =
    (await context.isAdmin('contacts')) || (await context.isReader('contacts'));
  return mayRead ? allow : deny;
}
