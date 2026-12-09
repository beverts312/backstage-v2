import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to see company events.
 *
 * @public
 */
export const calendarEventReadPermission = createPermission({
  name: 'calendar.event.read',
  attributes: { action: 'read' },
});

/**
 * Permission to create company events.
 *
 * @public
 */
export const calendarEventCreatePermission = createPermission({
  name: 'calendar.event.create',
  attributes: { action: 'create' },
});

/**
 * Permission to change company events, including single occurrences of a
 * recurring event.
 *
 * @public
 */
export const calendarEventUpdatePermission = createPermission({
  name: 'calendar.event.update',
  attributes: { action: 'update' },
});

/**
 * Permission to delete company events.
 *
 * @public
 */
export const calendarEventDeletePermission = createPermission({
  name: 'calendar.event.delete',
  attributes: { action: 'delete' },
});

/**
 * All permissions defined by the calendar plugin.
 *
 * @public
 */
export const calendarPermissions = [
  calendarEventReadPermission,
  calendarEventCreatePermission,
  calendarEventUpdatePermission,
  calendarEventDeletePermission,
];
