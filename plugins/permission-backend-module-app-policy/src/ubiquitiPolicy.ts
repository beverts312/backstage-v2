import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import {
  ubiquitiClientReadPermission,
  ubiquitiDeviceReadPermission,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The Ubiquiti plugin's rules:
 *
 * - members of `ubiquiti.readers` may see the live status of devices, and
 *   connected clients;
 * - members of `ubiquiti.admins` may too, and may also import clients, by
 *   pull request or directly, and associate entities with a site;
 * - nobody else may do anything, as clients show who is home and what they
 *   own.
 */
export async function ubiquitiPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (await context.isAdmin('ubiquiti')) {
    return allow;
  }
  const isRead = [
    ubiquitiDeviceReadPermission,
    ubiquitiClientReadPermission,
  ].some(read => isPermission(permission, read));
  return isRead && (await context.isReader('ubiquiti')) ? allow : deny;
}
