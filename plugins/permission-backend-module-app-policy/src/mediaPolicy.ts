import {
  AuthorizeResult,
  PermissionCondition,
  PermissionCriteria,
  PermissionRuleParams,
  PolicyDecision,
  isPermission,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import {
  catalogConditions,
  createCatalogConditionalDecision,
} from '@backstage/plugin-catalog-backend/alpha';
import { mediaConditions } from '@beverts312/backstage-plugin-catalog-backend-module-media';
import {
  MEDIA_ASSET_KIND,
  MEDIA_COLLECTION_KIND,
  MediaAccessRole,
  mediaAssetAccessUpdatePermission,
  mediaAssetImportPermission,
  mediaAssetUpdatePermission,
  mediaCollectionCreatePermission,
} from '@beverts312/backstage-plugin-media-common';
import type { PolicyContext } from './AppPermissionPolicy';

/** A condition on catalog entities. */
export type CatalogCriteria = PermissionCriteria<
  PermissionCondition<'catalog-entity', PermissionRuleParams>
>;

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

/** Any entity, except assets and collections for which the user doesn't have a role. */
export async function exceptMediaWithoutRole(
  role: MediaAccessRole,
  context: PolicyContext,
): Promise<CatalogCriteria> {
  return {
    anyOf: [
      {
        not: catalogConditions.isEntityKind({
          kinds: [MEDIA_ASSET_KIND, MEDIA_COLLECTION_KIND],
        }),
      },
      mediaConditions.hasMediaRole({
        role,
        claims: await context.ownershipEntityRefs(),
      }),
    ],
  };
}

/**
 * The rules for what the media plugin adds: editors of an asset may change its
 * details, and its admins and owner also its access. Members of `media.admins`
 * may do so for every asset. Members of `global.storage.admin` may import files from
 * buckets, as they can read them all, and create collections for them. Members of `media.admins` still need to be able to
 * do that, which media-backend checks. Who may view one is up to `catalogPolicy`.
 */
export async function mediaPolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  if (await context.isAdmin('media')) {
    return allow;
  }
  if (
    isPermission(permission, mediaAssetImportPermission) ||
    isPermission(permission, mediaCollectionCreatePermission)
  ) {
    return (await context.isAdmin('storage')) ? allow : deny;
  }
  if (!context.user) {
    return deny;
  }
  const claims = await context.ownershipEntityRefs();
  const isMedia = catalogConditions.isEntityKind({ kinds: [MEDIA_ASSET_KIND] });
  if (isPermission(permission, mediaAssetUpdatePermission)) {
    return createCatalogConditionalDecision(permission, {
      allOf: [
        isMedia,
        mediaConditions.hasMediaRole({ role: 'editor', claims }),
      ],
    });
  }
  if (isPermission(permission, mediaAssetAccessUpdatePermission)) {
    return createCatalogConditionalDecision(permission, {
      allOf: [isMedia, mediaConditions.hasMediaRole({ role: 'admin', claims })],
    });
  }
  return deny;
}
