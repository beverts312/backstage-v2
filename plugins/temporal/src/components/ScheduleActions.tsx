import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Text,
  TextField,
} from '@backstage/ui';
import {
  TemporalOverlapPolicy,
  TemporalScheduleDetail,
  temporalScheduleControlPermission,
  TemporalWorkflowRef,
} from '@beverts312/backstage-plugin-temporal-common';
import { useState } from 'react';
import { TemporalApi, temporalApiRef } from '../api';
import { useRunLink } from '../useLinks';

type Action = 'pause' | 'unpause' | 'trigger';

/** As long as the backend takes. */
const MAX_NOTE = 500;

const TEXTS: Record<Action, { label: string; effect: string; failed: string }> =
  {
    pause: {
      label: 'Pause',
      effect: 'It starts no more runs until it is unpaused. Active runs go on.',
      failed: 'Could not pause the schedule',
    },
    unpause: {
      label: 'Unpause',
      effect: 'It starts runs again, from its next time on.',
      failed: 'Could not unpause the schedule',
    },
    trigger: {
      label: 'Run now',
      effect: 'This starts real work, right away.',
      failed: 'Could not run the schedule',
    },
  };

/** What happens if a run is still active. */
const OVERLAP: Record<TemporalOverlapPolicy, string> = {
  skip: 'If a run is still active, this does nothing.',
  'buffer-one':
    'If a run is still active, this waits for it, unless another is waiting already.',
  'buffer-all': 'If a run is still active, this waits for it.',
  'cancel-other': 'If a run is still active, that is canceled first.',
  'terminate-other': 'If a run is still active, that is terminated.',
  'allow-all': 'If a run is still active, both go on.',
};

const CHECKS = 6;
const CHECK_INTERVAL_MS = 500;

type Outcome = { run?: TemporalWorkflowRef };

/**
 * Runs a schedule, and looks for the run that starts. Temporal doesn't tell
 * whether there is one.
 */
async function trigger(
  temporalApi: TemporalApi,
  namespace: string,
  scheduleId: string,
): Promise<Outcome> {
  const { recentRuns } = await temporalApi.getSchedule(namespace, scheduleId);
  const known = new Set(recentRuns.map(({ runId }) => runId));
  await temporalApi.triggerSchedule(namespace, scheduleId);
  for (let check = 0; check < CHECKS; check++) {
    await new Promise(resolve => setTimeout(resolve, CHECK_INTERVAL_MS));
    // It is triggered already, so failing to look is no failure.
    const now = await temporalApi
      .getSchedule(namespace, scheduleId)
      .catch(() => undefined);
    const run = now?.recentRuns.find(({ runId }) => runId && !known.has(runId));
    if (run?.workflowId && run.runId) {
      return { run: { workflowId: run.workflowId, runId: run.runId } };
    }
  }
  return {};
}

function OutcomeText(props: { namespace: string; outcome: Outcome }) {
  const { namespace, outcome } = props;
  const runLink = useRunLink();
  return outcome.run ? (
    <Alert
      status="success"
      icon
      role="status"
      title="A run has started"
      description={
        <Link href={runLink(namespace, outcome.run)}>
          {outcome.run.workflowId}
        </Link>
      }
    />
  ) : (
    <Alert
      status="warning"
      icon
      role="status"
      title="No new run was seen yet"
      description="Temporal has the request, but may not start a run for it, such as when one is still active. Check the recent runs before you try again."
    />
  );
}

function ActionDialog(props: {
  action: Action;
  namespace: string;
  schedule: TemporalScheduleDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const { action, namespace, schedule, onClose, onDone } = props;
  const { scheduleId, workflowType, overlapPolicy } = schedule;
  const { label, effect, failed } = TEXTS[action];
  const temporalApi = useApi(temporalApiRef);
  const [note, setNote] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const [outcome, setOutcome] = useState<Outcome>();

  const confirm = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      if (action === 'trigger') {
        setOutcome(await trigger(temporalApi, namespace, scheduleId));
      } else {
        const reason = note.trim() || undefined;
        await (action === 'pause'
          ? temporalApi.pauseSchedule(namespace, scheduleId, reason)
          : temporalApi.unpauseSchedule(namespace, scheduleId, reason));
        onClose();
      }
    } catch (e) {
      setError(e as Error);
    } finally {
      setIsBusy(false);
      // Also after an error, as it can have worked nevertheless.
      onDone();
    }
  };

  let body = (
    <Flex direction="column" gap="3">
      <Text style={{ overflowWrap: 'anywhere' }}>
        Schedule <strong>{scheduleId}</strong>, which runs the workflow{' '}
        <strong>{workflowType ?? 'of an unknown type'}</strong>.
      </Text>
      <Text>{effect}</Text>
      {action === 'trigger' ? (
        <Text>{OVERLAP[overlapPolicy]}</Text>
      ) : (
        <TextField
          label="Note"
          secondaryLabel="Optional"
          description="Why. Everyone who can see the schedule sees it, with your name."
          maxLength={MAX_NOTE}
          value={note}
          onChange={setNote}
        />
      )}
      {error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title={failed}
          description={
            <>
              <div>
                {ResponseError.is(error) ? error.cause.message : error.message}
              </div>
              {action === 'trigger' && (
                <div>Check the recent runs before you try again.</div>
              )}
            </>
          }
        />
      )}
    </Flex>
  );
  if (outcome) {
    body = <OutcomeText namespace={namespace} outcome={outcome} />;
  }

  return (
    <Dialog
      isOpen
      // Not while it isn't known how it ends.
      onOpenChange={isOpen => !isOpen && !isBusy && onClose()}
    >
      <DialogHeader>{`${label}: ${scheduleId}`}</DialogHeader>
      <DialogBody>{body}</DialogBody>
      <DialogFooter>
        {outcome ? (
          <Button variant="primary" onPress={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="primary" isPending={isBusy} onPress={confirm}>
              {label}
            </Button>
            <Button variant="secondary" isDisabled={isBusy} onPress={onClose}>
              Cancel
            </Button>
          </>
        )}
      </DialogFooter>
    </Dialog>
  );
}

/** Buttons to control a schedule, for users who may. */
export function ScheduleActions(props: {
  namespace: string;
  schedule: TemporalScheduleDetail;
  onDone: () => void;
}) {
  const { namespace, schedule, onDone } = props;
  const { allowed } = usePermission({
    permission: temporalScheduleControlPermission,
  });
  const [action, setAction] = useState<Action>();
  if (!allowed) {
    return null;
  }
  const toggle = schedule.paused ? 'unpause' : 'pause';
  return (
    <Flex gap="2">
      <Button variant="primary" onPress={() => setAction('trigger')}>
        {TEXTS.trigger.label}
      </Button>
      <Button variant="secondary" onPress={() => setAction(toggle)}>
        {TEXTS[toggle].label}
      </Button>
      {action && (
        <ActionDialog
          action={action}
          namespace={namespace}
          schedule={schedule}
          onClose={() => setAction(undefined)}
          onDone={onDone}
        />
      )}
    </Flex>
  );
}
