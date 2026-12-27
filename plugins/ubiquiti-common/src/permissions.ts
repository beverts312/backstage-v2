import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to see the live status of a site's routers, switches and access
 * points, with their IP addresses and firmware versions.
 *
 * @public
 */
export const ubiquitiDeviceReadPermission = createPermission({
  name: 'ubiquiti.device.read',
  attributes: { action: 'read' },
});

/**
 * Permission to see the clients that are connected to a site.
 *
 * @public
 */
export const ubiquitiClientReadPermission = createPermission({
  name: 'ubiquiti.client.read',
  attributes: { action: 'read' },
});

/**
 * Permission to import clients into the catalog, by pull request. To do it
 * without one also needs {@link ubiquitiClientImportDirectPermission}.
 *
 * @public
 */
export const ubiquitiClientImportPermission = createPermission({
  name: 'ubiquiti.client.import',
  attributes: { action: 'create' },
});

/**
 * Permission to commit imported clients to the base branch of the catalog repo,
 * without a pull request.
 *
 * @public
 */
export const ubiquitiClientImportDirectPermission = createPermission({
  name: 'ubiquiti.client.import-direct',
  attributes: { action: 'create' },
});

/**
 * Permission to associate catalog entities with a site, or undo that, by pull
 * request.
 *
 * @public
 */
export const ubiquitiEntityAssociatePermission = createPermission({
  name: 'ubiquiti.entity.associate',
  attributes: { action: 'update' },
});

/**
 * All permissions defined by the Ubiquiti plugin.
 *
 * @public
 */
export const ubiquitiPermissions = [
  ubiquitiDeviceReadPermission,
  ubiquitiClientReadPermission,
  ubiquitiClientImportPermission,
  ubiquitiClientImportDirectPermission,
  ubiquitiEntityAssociatePermission,
];
