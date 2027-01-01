import {
  AuthorizeResult,
  PolicyDecision,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import type { PolicyContext } from './AppPermissionPolicy';

/**
 * The rules for what the people plugin adds: only members of
 * `people.admins` may change people, or search for their profiles. Who may
 * see people is up to `catalogPolicy`.
 */
export async function peoplePolicy(
  _request: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  return {
    result: (await context.isAdmin('people'))
      ? AuthorizeResult.ALLOW
      : AuthorizeResult.DENY,
  };
}
