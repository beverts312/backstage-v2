import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import { kasaStateReadPermission } from '@beverts312/backstage-plugin-kasa-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The Kasa plugin's rules:
 *
 * - signed-in users may see devices and whether they are on;
 * - members of `kasa.admins` may also control them, except protected ones.
 */
export async function kasaPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (!context.user) {
    return deny;
  }
  if (isPermission(permission, kasaStateReadPermission)) {
    return allow;
  }
  return (await context.isAdmin('kasa')) ? allow : deny;
}
