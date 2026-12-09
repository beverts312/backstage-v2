import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import { calendarEventReadPermission } from '@beverts312/backstage-plugin-calendar-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The company calendar's rules:
 *
 * - signed-in users may see events;
 * - members of `calendar.admins` may also create, change and delete them.
 */
export async function calendarPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (!context.user) {
    return deny;
  }
  if (isPermission(permission, calendarEventReadPermission)) {
    return allow;
  }
  return (await context.isAdmin('calendar')) ? allow : deny;
}
