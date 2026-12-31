import { usePermission } from '@backstage/plugin-permission-react';
import { ringRecordingExportPermission } from '@beverts312/backstage-plugin-ring-common';
import { cameraReadPermission } from '@beverts312/backstage-plugin-smart-home-common';
import { storageObjectWritePermission } from '@beverts312/backstage-plugin-storage-common';

/** Whether the user may copy recordings to buckets. The backend checks that too. */
export function useCanExport(): boolean {
  const ring = usePermission({ permission: ringRecordingExportPermission });
  const camera = usePermission({ permission: cameraReadPermission });
  const storage = usePermission({ permission: storageObjectWritePermission });
  return ring.allowed && camera.allowed && storage.allowed;
}
