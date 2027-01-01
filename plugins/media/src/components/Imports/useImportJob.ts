import { useApi } from '@backstage/frontend-plugin-api';
import { MediaImportJob } from '@beverts312/backstage-plugin-media-common';
import { useCallback, useState } from 'react';
import { mediaApiRef } from '../../api';
import { isRunning } from '../Scans/ScanStatus';
import { usePolled } from '../usePolled';

const POLL_MS = 2_000;

/**
 * Follows an import for as long as it runs.
 *
 * @param start - Its ID, and what is known about it already. Undefined if there is none yet.
 */
export function useImportJob(
  start: Pick<MediaImportJob, 'id'> | MediaImportJob | undefined,
) {
  const mediaApi = useApi(mediaApiRef);
  const id = start?.id;
  const get = useCallback(
    async () => (id === undefined ? undefined : mediaApi.getImportJob(id)),
    [mediaApi, id],
  );
  const { value, error, load } = usePolled(
    get,
    job => job !== undefined && isRunning(job),
    POLL_MS,
  );
  const [stopError, setStopError] = useState<Error>();
  const [isStopping, setIsStopping] = useState(false);

  async function stop() {
    setStopError(undefined);
    setIsStopping(true);
    try {
      await mediaApi.stopImportJob(id!);
      await load();
    } catch (e) {
      setStopError(e as Error);
    } finally {
      setIsStopping(false);
    }
  }

  const known = start && 'state' in start ? start : undefined;
  // Not the one before.
  const job = value && value.id === id ? value : known;
  return { job, error: error ?? stopError, stop, isStopping };
}
