import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to see thermostats and what they report, such as the temperature.
 *
 * @public
 */
export const nestStateReadPermission = createPermission({
  name: 'nest.state.read',
  attributes: { action: 'read' },
});

/**
 * Permission to set the temperature, mode and eco of thermostats.
 *
 * @public
 */
export const nestStateControlPermission = createPermission({
  name: 'nest.state.control',
  attributes: { action: 'update' },
});

/**
 * All permissions defined by the Nest plugin.
 *
 * @public
 */
export const nestPermissions = [
  nestStateReadPermission,
  nestStateControlPermission,
];
