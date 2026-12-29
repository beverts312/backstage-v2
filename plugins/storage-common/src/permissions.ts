import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to list and download the objects of any bucket in the catalog.
 *
 * @public
 */
export const storageObjectReadPermission = createPermission({
  name: 'storage.object.read',
  attributes: { action: 'read' },
});

/**
 * Permission to upload objects to any bucket in the catalog, and to replace those that
 * are there.
 *
 * @public
 */
export const storageObjectWritePermission = createPermission({
  name: 'storage.object.write',
  attributes: { action: 'update' },
});

/**
 * Permission to delete objects from any bucket in the catalog.
 *
 * @public
 */
export const storageObjectDeletePermission = createPermission({
  name: 'storage.object.delete',
  attributes: { action: 'delete' },
});

/**
 * Permission to see how large the buckets in the catalog are, and what that costs.
 *
 * @public
 */
export const storageUsageReadPermission = createPermission({
  name: 'storage.usage.read',
  attributes: { action: 'read' },
});

/**
 * All permissions defined by the storage plugin.
 *
 * @public
 */
export const storagePermissions = [
  storageObjectReadPermission,
  storageObjectWritePermission,
  storageObjectDeletePermission,
  storageUsageReadPermission,
];
