import {
  AuthorizeResult,
  PolicyDecision,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import type { PolicyContext } from './AppPermissionPolicy';

/**
 * The rules for what the contacts plugin adds: only members of
 * `contacts.admins` may change contacts, or search for their profiles. Who may
 * see contacts is up to `catalogPolicy`.
 */
export async function contactsPolicy(
  _request: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  return {
    result: (await context.isAdmin('contacts'))
      ? AuthorizeResult.ALLOW
      : AuthorizeResult.DENY,
  };
}
