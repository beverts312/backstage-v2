import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import {
  temporalNamespaceReadPermission,
  temporalScheduleReadPermission,
  temporalWorkflowReadPermission,
} from '@beverts312/backstage-plugin-temporal-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The Temporal plugin's rules:
 *
 * - members of `temporal.readers` may see namespaces, workflow runs and
 *   schedules;
 * - members of `temporal.admins` may too, and may also see inputs and results,
 *   which can have secrets in them, and pause and trigger schedules;
 * - nobody else may do anything, as Temporal itself may have no sign-in.
 */
export async function temporalPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (await context.isAdmin('temporal')) {
    return allow;
  }
  const isForReaders = [
    temporalNamespaceReadPermission,
    temporalWorkflowReadPermission,
    temporalScheduleReadPermission,
  ].some(read => isPermission(permission, read));
  return isForReaders && (await context.isReader('temporal')) ? allow : deny;
}
