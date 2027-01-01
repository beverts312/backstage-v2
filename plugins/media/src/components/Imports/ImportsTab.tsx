import { Content } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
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
import { MediaImportJobList } from '@beverts312/backstage-plugin-media-common';
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { mediaApiRef } from '../../api';
import { importsRouteRef } from '../../routes';
import { messageOf } from '../EditAsset/useSave';
import { formatTime, isRunning, ScanStatus } from '../Scans/ScanStatus';
import { usePolled } from '../usePolled';
import { describeProgress, ImportJobView } from './ImportJobView';
import { IMPORT_PARAM } from './RunningImports';
import { useImportJob } from './useImportJob';

const POLL_MS = 5_000;

const COLUMNS = [
  { id: 'location', label: 'Location' },
  { id: 'status', label: 'Status' },
  { id: 'files', label: 'Files' },
  { id: 'failed', label: 'Failed' },
  { id: 'started', label: 'Started' },
];

const hasRunning = ({ jobs }: MediaImportJobList) => jobs.some(isRunning);

const Loading = () => (
  <div role="status" aria-label="Loading">
    <Skeleton style={{ width: '100%', height: 160 }} />
  </div>
);

function JobTable({ jobs }: MediaImportJobList) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <TableRoot style={{ minWidth: 700 }} aria-label="Imports">
        <TableHeader columns={COLUMNS}>
          {({ id, label }) => (
            <Column id={id} isRowHeader={id === 'location'}>
              {label}
            </Column>
          )}
        </TableHeader>
        <TableBody>
          {jobs.map(job => (
            <Row key={job.id} id={job.id} textValue={job.bucket}>
              <Cell>
                <EntityRefLink entityRef={job.bucket} hideIcon />
              </Cell>
              <Cell>
                <ScanStatus state={job.state} />
              </Cell>
              <Cell>
                <Link href={`?${IMPORT_PARAM}=${job.id}`}>
                  {describeProgress(job)}
                </Link>
              </Cell>
              <Cell>
                <Text color={job.failed ? 'danger' : 'secondary'}>
                  {job.failed.toLocaleString()}
                </Text>
              </Cell>
              <Cell>
                <Text>{formatTime(job.startedAt)}</Text>
              </Cell>
            </Row>
          ))}
        </TableBody>
      </TableRoot>
    </div>
  );
}

function ImportOverview() {
  const mediaApi = useApi(mediaApiRef);
  const get = useCallback(() => mediaApi.getImportJobs(), [mediaApi]);
  const { value, error } = usePolled(get, hasRunning, POLL_MS);
  return (
    <Flex direction="column" gap="4">
      <Text as="p" color="secondary">
        When you import many files at once, that goes on in the background. Only
        you see your imports here.
      </Text>
      {error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="Your imports can't be loaded right now"
          description={messageOf(error)}
        />
      )}
      {!value && !error && <Loading />}
      {value?.jobs.length === 0 && (
        <Text as="p">You have no imports from the last 30 days.</Text>
      )}
      {value && value.jobs.length > 0 && <JobTable jobs={value.jobs} />}
    </Flex>
  );
}

function ImportDetails({ id }: { id: string }) {
  const getImportsPath = useRouteRef(importsRouteRef);
  const { job, error, stop, isStopping } = useImportJob({ id });
  return (
    <Flex direction="column" gap="4">
      <div>
        <Link href={getImportsPath?.() ?? '?'}>All imports</Link>
      </div>
      {!job && !error && <Loading />}
      {!job && error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="The import can't be loaded"
          description={messageOf(error)}
        />
      )}
      {job && (
        <>
          <Flex
            justify="between"
            align="center"
            gap="4"
            style={{ flexWrap: 'wrap' }}
          >
            <Flex direction="column" gap="1">
              <Text as="h2" variant="title-x-small">
                <EntityRefLink entityRef={job.bucket} hideIcon />
              </Text>
              <Text as="p" variant="body-small" color="secondary">
                Started {formatTime(job.startedAt)}
              </Text>
            </Flex>
            {isRunning(job) && (
              <Button
                variant="secondary"
                isPending={isStopping || job.isStopping}
                onPress={stop}
              >
                Stop
              </Button>
            )}
          </Flex>
          <ImportJobView job={job} error={error} />
        </>
      )}
    </Flex>
  );
}

/** The user's latest imports of many files, or how one of them goes. */
export function ImportsTab() {
  const [params] = useSearchParams();
  const id = params.get(IMPORT_PARAM);
  return (
    <Content>
      {id ? <ImportDetails key={id} id={id} /> : <ImportOverview />}
    </Content>
  );
}
