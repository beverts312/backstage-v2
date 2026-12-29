import {
  AuthorizeResult,
  PolicyDecision,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import type { PolicyContext } from './AppPermissionPolicy';

/**
 * The storage plugin's rules:
 *
 * - users and groups in `global.storage.admin` may list, download, upload and delete
 *   the objects of every bucket in the catalog;
 * - nobody else may do anything, as buckets can have secrets in them.
 */
export async function storagePolicy(
  _request: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  return {
    result: (await context.isAdmin('storage'))
      ? AuthorizeResult.ALLOW
      : AuthorizeResult.DENY,
  };
}
