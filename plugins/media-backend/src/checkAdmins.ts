import { BackstageCredentials } from '@backstage/backend-plugin-api';
import { RELATION_HAS_MEMBER } from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  MediaAssetSharing,
  getMediaAssetAdmins,
} from '@beverts312/backstage-plugin-media-common';

/** A typo in the owner could otherwise leave an asset or collection that nobody can manage. */
export async function checkAdmins(
  catalog: CatalogService,
  sharing: MediaAssetSharing,
  credentials: BackstageCredentials,
  what: 'asset' | 'collection' = 'asset',
) {
  const { items } = await catalog.getEntitiesByRefs(
    { entityRefs: getMediaAssetAdmins(sharing) },
    { credentials },
  );
  const isSomeone = items.some(
    entity =>
      entity?.kind === 'User' ||
      (entity?.kind === 'Group' &&
        entity.relations?.some(({ type }) => type === RELATION_HAS_MEMBER)),
  );
  if (!isSomeone) {
    throw new InputError(
      `Nobody could manage this ${what} then. Its owner or one of its admins must be a user, or a group with members, in the catalog`,
    );
  }
}
