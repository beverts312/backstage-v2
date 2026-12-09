import {
  AuthorizeResult,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import {
  glossaryChangeRequestCreatePermission,
  glossaryChangeRequestReviewPermission,
  glossaryTermDeletePermission,
  glossaryTermReadPermission,
  glossaryTermUpdatePermission,
} from '@beverts312/backstage-plugin-glossary-common';
import {
  createGlossaryTermConditionalDecision,
  glossaryTermConditions,
} from '@beverts312/backstage-plugin-glossary-backend';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/**
 * The glossary's rules:
 *
 * - everyone may read terms;
 * - signed-in users may propose changes;
 * - owners of a term may change, delete and review changes to it;
 * - members of `glossary.admins` may do all of that for any term, and may
 *   create terms directly or approve requests for new terms.
 */
export async function glossaryPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (isPermission(permission, glossaryTermReadPermission)) {
    return allow;
  }
  if (!context.user) {
    return deny;
  }
  if (isPermission(permission, glossaryChangeRequestCreatePermission)) {
    return allow;
  }
  if (await context.isAdmin('glossary')) {
    return allow;
  }
  if (
    isPermission(permission, glossaryTermUpdatePermission) ||
    isPermission(permission, glossaryTermDeletePermission) ||
    isPermission(permission, glossaryChangeRequestReviewPermission)
  ) {
    return createGlossaryTermConditionalDecision(
      permission,
      glossaryTermConditions.isTermOwner({
        claims: await context.ownershipEntityRefs(),
      }),
    );
  }
  // Only admins create terms directly or approve requests for new terms.
  return deny;
}
