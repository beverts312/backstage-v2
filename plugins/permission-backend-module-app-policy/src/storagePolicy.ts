import {
  AuthorizeResult,
  PolicyDecision,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import { storageUsageReadPermission } from '@beverts312/backstage-plugin-storage-common';
import type { PolicyContext } from './AppPermissionPolicy';

/**
 * The storage plugin's rules:
 *
 * - users and groups in `global.storage.admin` may list, download, upload and delete
 *   the objects of every bucket in the catalog;
 * - everyone who is signed in may see how large the buckets are, and what that costs;
 * - nobody else may do anything more, as buckets can have secrets in them.
 */
export async function storagePolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (permission.name === storageUsageReadPermission.name) {
    return {
      result: context.user ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
    };
  }
  return {
    result: (await context.isAdmin('storage'))
      ? AuthorizeResult.ALLOW
      : AuthorizeResult.DENY,
  };
}
