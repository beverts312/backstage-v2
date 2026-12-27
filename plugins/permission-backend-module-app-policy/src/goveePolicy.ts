import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import { goveeStateReadPermission } from '@beverts312/backstage-plugin-govee-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The Govee plugin's rules:
 *
 * - signed-in users may see the state of lights;
 * - members of `govee.admins` may also control them.
 */
export async function goveePolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (!context.user) {
    return deny;
  }
  if (isPermission(permission, goveeStateReadPermission)) {
    return allow;
  }
  return (await context.isAdmin('govee')) ? allow : deny;
}
