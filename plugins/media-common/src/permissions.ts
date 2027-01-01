import { RESOURCE_TYPE_CATALOG_ENTITY } from '@backstage/plugin-catalog-common/alpha';
import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to edit the details of a media asset, such as its title and tags.
 *
 * @public
 */
export const mediaAssetUpdatePermission = createPermission({
  name: 'media.asset.update',
  attributes: { action: 'update' },
  resourceType: RESOURCE_TYPE_CATALOG_ENTITY,
});

/**
 * Permission to change the owner of a media asset, and who may view, edit and
 * manage it.
 *
 * @public
 */
export const mediaAssetAccessUpdatePermission = createPermission({
  name: 'media.asset.access.update',
  attributes: { action: 'update' },
  resourceType: RESOURCE_TYPE_CATALOG_ENTITY,
});

/**
 * Permission to import files from buckets as media assets. It is about no asset, as there
 * is none yet. The user also has to be able to read the bucket.
 *
 * @public
 */
export const mediaAssetImportPermission = createPermission({
  name: 'media.asset.import',
  attributes: { action: 'create' },
});

/**
 * Permission to create media collections. It is about no collection, as there is none yet.
 *
 * @public
 */
export const mediaCollectionCreatePermission = createPermission({
  name: 'media.collection.create',
  attributes: { action: 'create' },
});

/**
 * The permissions of the media plugin that are for one asset. To view an
 * asset takes the catalog's `catalog.entity.read`, and to remove it
 * `catalog.entity.delete`.
 *
 * @public
 */
export const mediaPermissions = [
  mediaAssetUpdatePermission,
  mediaAssetAccessUpdatePermission,
];
