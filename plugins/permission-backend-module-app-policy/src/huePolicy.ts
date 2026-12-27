import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import { hueStateReadPermission } from '@beverts312/backstage-plugin-hue-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The Philips Hue plugin's rules:
 *
 * - signed-in users may see the state of lights;
 * - members of `hue.admins` may also control them.
 */
export async function huePolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (!context.user) {
    return deny;
  }
  if (isPermission(permission, hueStateReadPermission)) {
    return allow;
  }
  return (await context.isAdmin('hue')) ? allow : deny;
}
