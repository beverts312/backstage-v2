import { createPermission } from '@backstage/plugin-permission-common';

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
 * All permissions defined by the Ring plugin. What cameras see and record needs those of the
 * smart home plugin, `smart-home.camera.read` and `smart-home.camera.view`.
 *
 * @public
 */
export const ringPermissions = [
  ringRecordingExportPermission,
  ringAccountManagePermission,
];
