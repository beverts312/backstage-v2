import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to see readings. Motion shows whether someone is home, so nobody
 * should have it unless they are granted it.
 *
 * @public
 */
export const sensorsReadingReadPermission = createPermission({
  name: 'sensors.reading.read',
  attributes: { action: 'read' },
});

/** All permissions of the sensors plugin. @public */
export const sensorsPermissions = [sensorsReadingReadPermission];
