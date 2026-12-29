import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import { sensorsReadingReadPermission } from '@beverts312/backstage-plugin-sensors-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The sensors plugin's rules:
 *
 * - members of `sensors.readers` and `sensors.admins` may see readings;
 * - nobody else may, as motion shows whether someone is home.
 */
export async function sensorsPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (await context.isAdmin('sensors')) {
    return allow;
  }
  return isPermission(permission, sensorsReadingReadPermission) &&
    (await context.isReader('sensors'))
    ? allow
    : deny;
}
