import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { Alert, Link } from '@backstage/ui';
import {
  MediaImportJob,
  MediaImportJobList,
} from '@beverts312/backstage-plugin-media-common';
import { useCallback, useEffect, useRef } from 'react';
import { mediaApiRef } from '../../api';
import { importsRouteRef } from '../../routes';
import { isRunning } from '../Scans/ScanStatus';
import { usePolled } from '../usePolled';
import { describeProgress } from './ImportJobView';

/** The query parameter of the tab with the ID of the import to show. */
export const IMPORT_PARAM = 'import';

const POLL_MS = 5_000;

const hasRunning = ({ jobs }: MediaImportJobList) => jobs.some(isRunning);

/**
 * The user's running imports from a bucket.
 *
 * @param onImported - Called when more files of the bucket are imported.
 */
export function useRunningImports(
  bucket: string | undefined,
  onImported: () => void,
) {
  const mediaApi = useApi(mediaApiRef);
  const get = useCallback(() => mediaApi.getImportJobs(), [mediaApi]);
  const { value, load } = usePolled(get, hasRunning, POLL_MS);
  const jobs = value?.jobs.filter(job => job.bucket === bucket);
  const imported = jobs?.reduce((sum, job) => sum + job.imported, 0);
  const before = useRef<number>();
  const callback = useRef(onImported);
  callback.current = onImported;
  useEffect(() => {
    if (before.current !== undefined && before.current !== imported) {
      callback.current();
    }
    before.current = imported;
  }, [imported]);
  return { running: jobs?.filter(isRunning) ?? [], load };
}

/** Says how far imports are, without being in the way. */
export function RunningImports({ jobs }: { jobs: MediaImportJob[] }) {
  const importsPath = useRouteRef(importsRouteRef)?.();
  return (
    <>
      {jobs.map(job => (
        <Alert
          key={job.id}
          status="info"
          loading
          role="status"
          title={`Importing: ${describeProgress(job)}`}
          customActions={
            importsPath && (
              <Link href={`${importsPath}?${IMPORT_PARAM}=${job.id}`}>
                See the import
              </Link>
            )
          }
        />
      ))}
    </>
  );
}
