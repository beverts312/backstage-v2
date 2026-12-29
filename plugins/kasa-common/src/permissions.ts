import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to see devices, and whether they are on.
 *
 * @public
 */
export const kasaStateReadPermission = createPermission({
  name: 'kasa.state.read',
  attributes: { action: 'read' },
});

/**
 * Permission to switch and dim devices, except the protected ones.
 *
 * @public
 */
export const kasaStateControlPermission = createPermission({
  name: 'kasa.state.control',
  attributes: { action: 'update' },
});

/**
 * All permissions defined by the Kasa plugin.
 *
 * @public
 */
export const kasaPermissions = [
  kasaStateReadPermission,
  kasaStateControlPermission,
];
