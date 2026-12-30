import { useApiHolder } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { mediaAssetImportPermission } from '@beverts312/backstage-plugin-media-common';
import { ComponentType, lazy, Suspense } from 'react';
import { mediaApiRef } from '../../api';
import type { MediaImportDialogProps } from './ImportAssetsDialog';

const LazyDialog = lazy(() =>
  import('./ImportAssetsDialog').then(m => ({
    default: m.ImportAssetsDialog as ComponentType<MediaImportDialogProps>,
  })),
);

function MediaImportDialog(props: MediaImportDialogProps) {
  return (
    <Suspense fallback={null}>
      <LazyDialog {...props} />
    </Suspense>
  );
}

/**
 * For other plugins that put media files in buckets: a dialog that makes assets of them.
 * Undefined if the app doesn't have the media plugin, or the user may not import files.
 * The backend checks that too.
 *
 * @public
 */
export function useMediaImportDialog():
  | ComponentType<MediaImportDialogProps>
  | undefined {
  const isInstalled = useApiHolder().get(mediaApiRef) !== undefined;
  const { allowed } = usePermission({ permission: mediaAssetImportPermission });
  return isInstalled && allowed ? MediaImportDialog : undefined;
}
