import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import { ringPermissions } from '@beverts312/backstage-plugin-ring-common';
import type { PolicyContext } from './AppPermissionPolicy';

/**
 * The Ring plugin's rules: only members of `ring.admins` may export recordings and manage
 * the account. Who may see what cameras see and record is up to the smart home rules.
 */
export async function ringPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  // A new permission is denied until it has a rule, even for admins.
  const isKnown = ringPermissions.some(known =>
    isPermission(permission, known),
  );
  return {
    result:
      isKnown && (await context.isAdmin('ring'))
        ? AuthorizeResult.ALLOW
        : AuthorizeResult.DENY,
  };
}
