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
  catalogEntityDeletePermission,
  catalogEntityReadPermission,
  catalogLocationDeletePermission,
  catalogLocationReadPermission,
} from '@backstage/plugin-catalog-common/alpha';
import { templateDryRunPermission } from '@backstage/plugin-scaffolder-common/alpha';
import { CONTACTS_NAMESPACE } from '@beverts312/backstage-plugin-contacts-common';
import type { PolicyContext } from './AppPermissionPolicy';
import { CatalogCriteria, exceptMediaWithoutRole } from './mediaPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * Whether the user may read everything in the catalog, and so the files that it
 * comes from.
 */
async function mayReadEverything(context: PolicyContext): Promise<boolean> {
  const contacts =
    (await context.isAdmin('contacts')) || (await context.isReader('contacts'));
  return contacts && (await context.isAdmin('media'));
}

/**
 * The catalog's rules, which hide contacts and restricted media assets. Anyone
 * may do anything with other entities. For these, each rule applies on its own,
 * so access to all contacts gives none to media, and the other way around:
 *
 * - contacts are for `contacts.admins`, and `contacts.readers` may only read them;
 * - a media asset can be read and refreshed by whoever may view it, and deleted
 *   by its admins and owner. Members of `media.admins` may do so with all of them;
 * - what makes the backend read a URL of the user's choice is only for those who
 *   may read all of both. It would read the files of a contact or asset for
 *   them, as it has access to the catalog repo.
 */
export async function catalogPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (isResourcePermission(permission, RESOURCE_TYPE_CATALOG_ENTITY)) {
    const isRead = isPermission(permission, catalogEntityReadPermission);
    const criteria: CatalogCriteria[] = [];
    if (
      !(await context.isAdmin('contacts')) &&
      !(isRead && (await context.isReader('contacts')))
    ) {
      criteria.push({
        not: catalogConditions.hasMetadata({
          key: 'namespace',
          value: CONTACTS_NAMESPACE,
        }),
      });
    }
    if (!(await context.isAdmin('media'))) {
      const isDelete = isPermission(permission, catalogEntityDeletePermission);
      criteria.push(
        await exceptMediaWithoutRole(isDelete ? 'admin' : 'reader', context),
      );
    }
    const [first, ...rest] = criteria;
    return first
      ? createCatalogConditionalDecision(permission, {
          allOf: [first, ...rest],
        })
      : allow;
  }
  // A list of what is safe, so that new permissions are denied until checked.
  const isSafe = [
    catalogEntityCreatePermission,
    catalogLocationReadPermission,
    catalogLocationDeletePermission,
  ].some(safe => isPermission(permission, safe));
  return isSafe || (await mayReadEverything(context)) ? allow : deny;
}

/**
 * The scaffolder's rules: everything is allowed, except that only those who may
 * see all contacts and media assets may dry-run a template. It can be any
 * template, so it can fetch their files, and the result has what was fetched.
 */
export async function scaffolderPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (!isPermission(permission, templateDryRunPermission)) {
    return allow;
  }
  return (await mayReadEverything(context)) ? allow : deny;
}
