import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import {
  createSecurityEntityConditionalDecision,
  securityEntityConditions,
} from '@beverts312/backstage-plugin-security-backend';
import {
  securityExemptionRequestPermission,
  securityFindingReadPermission,
  securityPolicyReadPermission,
  securityReportCreatePermission,
} from '@beverts312/backstage-plugin-security-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The Security plugin's rules:
 *
 * - signed-in users may see policies, but not who fails them;
 * - owners of an entity may see its findings, and request exemptions for it;
 * - members of `security.readers` may see the findings of every entity;
 * - members of `security.admins` may do anything, except post reports;
 * - no user may post reports. Those come from access tokens, which never get
 *   here: Backstage checks their `accessRestrictions` instead.
 */
export async function securityPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (
    !context.user ||
    isPermission(permission, securityReportCreatePermission)
  ) {
    return deny;
  }
  if (isPermission(permission, securityPolicyReadPermission)) {
    return allow;
  }
  if (await context.isAdmin('security')) {
    return allow;
  }
  const isRead = isPermission(permission, securityFindingReadPermission);
  if (isRead && (await context.isReader('security'))) {
    return allow;
  }
  if (isRead || isPermission(permission, securityExemptionRequestPermission)) {
    return createSecurityEntityConditionalDecision(
      permission,
      securityEntityConditions.isEntityOwner({
        claims: await context.ownershipEntityRefs(),
      }),
    );
  }
  return deny;
}
