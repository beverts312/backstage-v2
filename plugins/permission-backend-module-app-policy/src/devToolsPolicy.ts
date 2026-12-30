import {
  AuthorizeResult,
  PolicyDecision,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import type { PolicyContext } from './AppPermissionPolicy';

/**
 * The DevTools plugin's rule: only members of `devTools.admins` may do anything,
 * as it shows the backend's config.
 */
export async function devToolsPolicy(
  _request: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  return {
    result: (await context.isAdmin('devtools'))
      ? AuthorizeResult.ALLOW
      : AuthorizeResult.DENY,
  };
}
