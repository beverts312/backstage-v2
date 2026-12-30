import { createPermission } from '@backstage/plugin-permission-common';

/**
 * Permission to see whether devices are online, and their events.
 *
 * @public
 */
export const ringEventReadPermission = createPermission({
  name: 'ring.event.read',
  attributes: { action: 'read' },
});

/**
 * Permission to see snapshots and live video.
 *
 * @public
 */
export const ringMediaReadPermission = createPermission({
  name: 'ring.media.read',
  attributes: { action: 'read' },
});

/**
 * Permission to copy recordings to a bucket.
 *
 * @public
 */
export const ringRecordingExportPermission = createPermission({
  name: 'ring.recording.export',
  attributes: {},
});

/**
 * Permission to link a Ring account, and to forget it.
 *
 * @public
 */
export const ringAccountManagePermission = createPermission({
  name: 'ring.account.manage',
  attributes: { action: 'update' },
});

/**
 * All permissions defined by the Ring plugin.
 *
 * @public
 */
export const ringPermissions = [
  ringEventReadPermission,
  ringMediaReadPermission,
  ringRecordingExportPermission,
  ringAccountManagePermission,
];
