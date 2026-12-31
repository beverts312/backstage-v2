import { Content } from '@backstage/core-components';
import { useApi } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Cell,
  Column,
  Flex,
  Link,
  Row,
  Skeleton,
  TableBody,
  TableHeader,
  TableRoot,
  Text,
} from '@backstage/ui';
import { MediaScanList } from '@beverts312/backstage-plugin-media-common';
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { mediaApiRef } from '../../api';
import { messageOf } from '../EditAsset/useSave';
import { usePolled } from '../usePolled';
import { ScanDetails } from './ScanDetails';
import { formatTime, isRunning, ScanStatus } from './ScanStatus';
import { SCAN_PARAM } from './useStartScan';

const POLL_MS = 5_000;

const COLUMNS = [
  { id: 'location', label: 'Location' },
  { id: 'folder', label: 'Folder' },
  { id: 'status', label: 'Status' },
  { id: 'found', label: 'Not in the library' },
  { id: 'started', label: 'Started' },
  { id: 'startedBy', label: 'Started by' },
];

const hasRunning = ({ scans }: MediaScanList) => scans.some(isRunning);

function ScanTable({ scans }: MediaScanList) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <TableRoot style={{ minWidth: 860 }} aria-label="Scans">
        <TableHeader columns={COLUMNS}>
          {({ id, label }) => (
            <Column id={id} isRowHeader={id === 'location'}>
              {label}
            </Column>
          )}
        </TableHeader>
        <TableBody>
          {scans.map(scan => (
            <Row key={scan.id} id={scan.id} textValue={scan.bucket}>
              <Cell>
                <EntityRefLink entityRef={scan.bucket} hideIcon />
              </Cell>
              <Cell>
                <Text style={{ overflowWrap: 'anywhere' }}>
                  {scan.folder || 'All of it'}
                </Text>
              </Cell>
              <Cell>
                <ScanStatus state={scan.state} />
              </Cell>
              <Cell>
                <Link href={`?${SCAN_PARAM}=${scan.id}`}>
                  {scan.found.toLocaleString()}{' '}
                  {scan.found === 1 ? 'file' : 'files'}
                </Link>
              </Cell>
              <Cell>
                <Text>{formatTime(scan.startedAt)}</Text>
              </Cell>
              <Cell>
                <EntityRefLink entityRef={scan.startedBy} hideIcon />
              </Cell>
            </Row>
          ))}
        </TableBody>
      </TableRoot>
    </div>
  );
}

function ScanOverview() {
  const mediaApi = useApi(mediaApiRef);
  const get = useCallback(() => mediaApi.getScans(), [mediaApi]);
  const { value, error } = usePolled(get, hasRunning, POLL_MS);
  return (
    <Flex direction="column" gap="4">
      <Text as="p" color="secondary">
        Scans look for media files that aren't in the library yet. To start one,
        go to Storage locations, or to the Objects tab of a bucket or file
        system for a single folder.
      </Text>
      {error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="The scans can't be loaded right now"
          description={messageOf(error)}
        />
      )}
      {!value && !error && (
        <div role="status" aria-label="Loading">
          <Skeleton style={{ width: '100%', height: 160 }} />
        </div>
      )}
      {value?.scans.length === 0 && (
        <Text as="p">There are no scans from the last 30 days.</Text>
      )}
      {value && value.scans.length > 0 && <ScanTable scans={value.scans} />}
    </Flex>
  );
}

/** The latest scans for media files without an asset, or what one of them found. */
export function ScansTab() {
  const [params] = useSearchParams();
  const id = params.get(SCAN_PARAM);
  return (
    <Content>
      {id ? <ScanDetails key={id} id={id} /> : <ScanOverview />}
    </Content>
  );
}
