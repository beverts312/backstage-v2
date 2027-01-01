import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { catalogApiRef, EntityRefLink } from '@backstage/plugin-catalog-react';
import { Alert, Button, Flex, Link, Skeleton, Text } from '@backstage/ui';
import { MediaScan } from '@beverts312/backstage-plugin-media-common';
import { useCallback, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { mediaApiRef } from '../../api';
import { scansRouteRef } from '../../routes';
import { messageOf } from '../EditAsset/useSave';
import { RunningImports, useRunningImports } from '../Imports/RunningImports';
import { usePolled } from '../usePolled';
import { ScanFiles } from './ScanFiles';
import { formatTime, isRunning } from './ScanStatus';
import { useStartScan } from './useStartScan';

const POLL_MS = 2_000;

const count = (n: number) =>
  `${n.toLocaleString()} ${n === 1 ? 'file' : 'files'}`;

/** How the scan went, or how far it is. */
function Progress({ scan }: { scan: MediaScan }) {
  const { state, seen, found, reason } = scan;
  const soFar = `Looked at ${count(
    seen,
  )}, and ${found.toLocaleString()} of them ${
    found === 1 ? 'is' : 'are'
  } media that isn't in the library.`;
  switch (state) {
    case 'running':
      return (
        <Alert
          status="info"
          loading
          role="status"
          title="Scanning…"
          description={`${soFar} It goes on if you leave this page.`}
        />
      );
    case 'done':
      return found ? (
        <Text role="status">{soFar}</Text>
      ) : (
        <Alert
          status="success"
          icon
          role="status"
          title="Nothing is missing from the library"
          description={`Looked at ${count(seen)}.`}
        />
      );
    case 'failed':
      return (
        <Alert
          status="danger"
          icon
          role="alert"
          title="The scan failed, so there may be more files"
          description={[reason, soFar].filter(Boolean).join(' ')}
        />
      );
    default:
      return (
        <Alert
          status="warning"
          icon
          role="status"
          title="The scan was stopped, so there may be more files"
          description={soFar}
        />
      );
  }
}

/** One scan, and the files that it found, to import them. */
export function ScanDetails({ id }: { id: string }) {
  const mediaApi = useApi(mediaApiRef);
  const catalogApi = useApi(catalogApiRef);
  const getScansPath = useRouteRef(scansRouteRef);
  const get = useCallback(() => mediaApi.getScan(id), [mediaApi, id]);
  const { value: scan, error, load } = usePolled(get, isRunning, POLL_MS);
  const { start, starting, error: startError } = useStartScan();
  const [stopError, setStopError] = useState<Error>();
  const [isStopping, setIsStopping] = useState(false);
  const bucket = scan?.bucket;
  const { value: entity } = useAsync(
    async () => bucket && catalogApi.getEntityByRef(bucket),
    [catalogApi, bucket],
  );

  async function stop() {
    setStopError(undefined);
    setIsStopping(true);
    try {
      await mediaApi.stopScan(id);
      await load();
    } catch (e) {
      setStopError(e as Error);
    } finally {
      setIsStopping(false);
    }
  }

  // The files that it imports go away from the scan.
  const imports = useRunningImports(bucket, load);

  const problem = error ?? startError ?? stopError;
  return (
    <Flex direction="column" gap="4">
      <div>
        <Link href={getScansPath?.() ?? '?'}>All scans</Link>
      </div>
      {problem && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="That didn't work"
          description={messageOf(problem)}
        />
      )}
      {!scan && !error && (
        <div role="status" aria-label="Loading">
          <Skeleton style={{ width: '100%', height: 160 }} />
        </div>
      )}
      {scan && (
        <>
          <Flex
            justify="between"
            align="center"
            gap="4"
            style={{ flexWrap: 'wrap' }}
          >
            <Flex direction="column" gap="1">
              <Text as="h2" variant="title-x-small">
                <EntityRefLink entityRef={scan.bucket} hideIcon />
                {scan.folder && ` / ${scan.folder}`}
              </Text>
              <Text as="p" variant="body-small" color="secondary">
                Started {formatTime(scan.startedAt)} by{' '}
                <EntityRefLink entityRef={scan.startedBy} hideIcon />
              </Text>
            </Flex>
            {isRunning(scan) ? (
              <Button variant="secondary" isPending={isStopping} onPress={stop}>
                Stop
              </Button>
            ) : (
              <Button
                variant="secondary"
                isPending={starting !== undefined}
                onPress={() => start(scan.bucket, scan.folder)}
              >
                Scan again
              </Button>
            )}
          </Flex>
          <Progress scan={scan} />
          <RunningImports jobs={imports.running} />
          <ScanFiles
            scan={scan}
            entity={entity || undefined}
            onChange={() => {
              load();
              imports.load();
            }}
          />
        </>
      )}
    </Flex>
  );
}
