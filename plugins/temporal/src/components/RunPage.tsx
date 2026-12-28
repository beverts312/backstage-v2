import { parseEntityRef } from '@backstage/catalog-model';
import { Content } from '@backstage/core-components';
import {
  BreadcrumbEntry,
  useApi,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { Button, Flex, Header, Link, Skeleton } from '@backstage/ui';
import {
  TemporalWorkflowRef,
  TemporalWorkflowRunDetail,
  temporalWorkflowPayloadReadPermission,
} from '@beverts312/backstage-plugin-temporal-common';
import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { temporalApiRef } from '../api';
import { taskRouteRef, workflowsRouteRef } from '../routes';
import { useLoad } from '../useLoad';
import { useRunLink } from '../useRunLink';
import { durationOf, formatTime } from './format';
import { LoadError } from './LoadError';
import { Failures, InfoCard, Rows } from './parts';
import { PendingActivities } from './PendingActivities';
import { RunPayloads } from './RunPayloads';
import { RunStatus } from './RunStatus';

/** Anything that can start workflows can write this, so it may be no ref. */
function EntityLink({ entityRef }: { entityRef: string }) {
  try {
    parseEntityRef(entityRef);
  } catch {
    return <>{entityRef}</>;
  }
  return <EntityRefLink entityRef={entityRef} />;
}

function TaskLink({ taskId }: { taskId: string }) {
  // Not there in an app without the scaffolder.
  const href = useRouteRef(taskRouteRef)?.({ taskId });
  return href ? <Link href={href}>{taskId}</Link> : <>{taskId}</>;
}

function Details(props: { namespace: string; run: TemporalWorkflowRunDetail }) {
  const { namespace, run } = props;
  const { initiator, parent } = run;
  const runLink = useRunLink();
  const { allowed: canReadPayloads } = usePermission({
    permission: temporalWorkflowPayloadReadPermission,
  });
  return (
    <Flex direction="column" gap="4">
      <InfoCard title="Overview">
        <Rows
          rows={[
            ['Status', <RunStatus status={run.status} />],
            ['Type', run.workflowType],
            ['Task queue', run.taskQueue],
            ['Started', formatTime(run.startTime)],
            ['Closed', formatTime(run.closeTime)],
            ['Duration', durationOf(run)],
            // The title has no room for a long one.
            ['Workflow ID', run.workflowId],
            ['Run ID', run.runId],
            [
              'Parent',
              parent && (
                <Link href={runLink(namespace, parent)}>
                  {parent.workflowId}
                </Link>
              ),
            ],
            [
              'Started by',
              initiator?.user && <EntityLink entityRef={initiator.user} />,
            ],
            [
              'Template',
              initiator?.template && (
                <EntityLink entityRef={initiator.template} />
              ),
            ],
            [
              'Scaffolder task',
              initiator?.taskId && <TaskLink taskId={initiator.taskId} />,
            ],
          ]}
        />
      </InfoCard>
      {run.failure && (
        <InfoCard
          title={run.status === 'terminated' ? 'Why it ended' : 'Failure'}
        >
          <Failures failures={run.failure} />
        </InfoCard>
      )}
      {run.pendingActivities.length > 0 && (
        <PendingActivities activities={run.pendingActivities} />
      )}
      {canReadPayloads && (
        <RunPayloads
          // There is more to load once it completes.
          key={run.status}
          namespace={namespace}
          run={run}
          hasResult={run.status === 'completed'}
        />
      )}
    </Flex>
  );
}

function Run(props: { namespace: string } & TemporalWorkflowRef) {
  const { namespace, workflowId, runId } = props;
  const temporalApi = useApi(temporalApiRef);
  const workflowsLink = useRouteRef(workflowsRouteRef);
  const runLink = useRunLink();
  const load = useCallback(
    () => temporalApi.getWorkflowRun(namespace, { workflowId, runId }),
    [temporalApi, namespace, workflowId, runId],
  );
  const { value: run, error, isLoading, reload } = useLoad(load);

  let body = (
    <div role="status" aria-label="Loading">
      <Skeleton height={200} />
    </div>
  );
  if (error) {
    body = (
      <LoadError
        error={error}
        what="this workflow run"
        notFound="This workflow run is not in Temporal. Closed runs are only kept for a while."
      />
    );
  } else if (run) {
    body = <Details namespace={namespace} run={run} />;
  }

  return (
    <BreadcrumbEntry
      entry={{ label: namespace, href: workflowsLink?.({ namespace }) ?? '' }}
    >
      <BreadcrumbEntry
        entry={{
          label: workflowId,
          href: runLink(namespace, { workflowId, runId }),
        }}
      >
        <Header
          title={workflowId}
          customActions={
            <Flex gap="3" align="center">
              {run?.uiUrl && (
                <Link href={run.uiUrl} target="_blank">
                  Open in Temporal
                </Link>
              )}
              <Button
                variant="secondary"
                onPress={reload}
                isPending={isLoading}
              >
                Refresh
              </Button>
            </Flex>
          }
        />
        <Content>{body}</Content>
      </BreadcrumbEntry>
    </BreadcrumbEntry>
  );
}

/** One workflow run. */
export function RunPage() {
  const { namespace = '', workflowId = '', runId = '' } = useParams();
  return (
    <Run
      // Starts over for another one, such as the parent.
      key={JSON.stringify([namespace, workflowId, runId])}
      namespace={namespace}
      workflowId={workflowId}
      runId={runId}
    />
  );
}
