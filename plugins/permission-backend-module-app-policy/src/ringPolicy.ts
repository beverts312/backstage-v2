import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import {
  ringEventReadPermission,
  ringPermissions,
} from '@beverts312/backstage-plugin-ring-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The Ring plugin's rules:
 *
 * - members of `ring.admins` may do everything that has a permission here;
 * - members of `ring.readers` may only see events and whether devices are online;
 * - nobody else may do anything, as events show whether someone is home.
 */
export async function ringPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  // A new permission is denied until it has a rule, even for admins.
  if (!ringPermissions.some(known => isPermission(permission, known))) {
    return deny;
  }
  if (await context.isAdmin('ring')) {
    return allow;
  }
  return isPermission(permission, ringEventReadPermission) &&
    (await context.isReader('ring'))
    ? allow
    : deny;
}
