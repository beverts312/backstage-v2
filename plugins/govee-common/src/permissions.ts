import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to see lights, and whether they are on.
 *
 * @public
 */
export const goveeStateReadPermission = createPermission({
  name: 'govee.state.read',
  attributes: { action: 'read' },
});

/**
 * Permission to control lights.
 *
 * @public
 */
export const goveeStateControlPermission = createPermission({
  name: 'govee.state.control',
  attributes: { action: 'update' },
});

/**
 * All permissions defined by the Govee plugin.
 *
 * @public
 */
export const goveePermissions = [
  goveeStateReadPermission,
  goveeStateControlPermission,
];
