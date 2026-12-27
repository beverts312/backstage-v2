import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to see lights, rooms and zones, and whether they are on.
 *
 * @public
 */
export const hueStateReadPermission = createPermission({
  name: 'hue.state.read',
  attributes: { action: 'read' },
});

/**
 * Permission to control lights, rooms and zones.
 *
 * @public
 */
export const hueStateControlPermission = createPermission({
  name: 'hue.state.control',
  attributes: { action: 'update' },
});

/**
 * All permissions defined by the Hue plugin.
 *
 * @public
 */
export const huePermissions = [
  hueStateReadPermission,
  hueStateControlPermission,
];
