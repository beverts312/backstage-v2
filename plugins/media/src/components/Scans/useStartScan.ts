import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { mediaAssetImportPermission } from '@beverts312/backstage-plugin-media-common';
import { storageObjectReadPermission } from '@beverts312/backstage-plugin-storage-common';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { mediaApiRef } from '../../api';
import { scansRouteRef } from '../../routes';

/** The name of the open scan in the URL. */
export const SCAN_PARAM = 'scan';

/** Whether the user may scan. The backend checks that too. */
export function useCanScan(): boolean {
  const { allowed: mayImport } = usePermission({
    permission: mediaAssetImportPermission,
  });
  const { allowed: mayRead } = usePermission({
    permission: storageObjectReadPermission,
  });
  return mayImport && mayRead;
}

/** Starts a scan and opens it. */
export function useStartScan() {
  const mediaApi = useApi(mediaApiRef);
  const navigate = useNavigate();
  const getScansPath = useRouteRef(scansRouteRef);
  const [error, setError] = useState<Error>();
  /** The entity ref of the bucket that a scan is about to start for. */
  const [starting, setStarting] = useState<string>();
  async function start(bucket: string, folder: string = '') {
    setError(undefined);
    setStarting(bucket);
    try {
      const { id } = await mediaApi.startScan(bucket, folder);
      navigate(`${getScansPath?.() ?? ''}?${SCAN_PARAM}=${id}`);
    } catch (e) {
      setError(e as Error);
    } finally {
      setStarting(undefined);
    }
  }
  return { start, starting, error };
}
