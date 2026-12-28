import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import { nestStateReadPermission } from '@beverts312/backstage-plugin-nest-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The Nest plugin's rules:
 *
 * - signed-in users may see thermostats and what they report;
 * - members of `nest.admins` may also control them.
 */
export async function nestPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (!context.user) {
    return deny;
  }
  if (isPermission(permission, nestStateReadPermission)) {
    return allow;
  }
  return (await context.isAdmin('nest')) ? allow : deny;
}
