import {
  AuthorizeResult,
  PolicyDecision,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import type { PolicyContext } from './AppPermissionPolicy';

/**
 * The places plugin's only rule: members of `places.admins` may say in which
 * place something is, and change layouts. Who may see places is up to the
 * catalog's rules.
 */
export async function placesPolicy(
  _request: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  return {
    result: (await context.isAdmin('places'))
      ? AuthorizeResult.ALLOW
      : AuthorizeResult.DENY,
  };
}
