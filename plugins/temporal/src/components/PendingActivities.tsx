import { Flex, Text } from '@backstage/ui';
import {
  TemporalActivityState,
  TemporalPendingActivity,
} from '@beverts312/backstage-plugin-temporal-common';
import { formatTime } from './format';
import { Failures, InfoCard, Rows } from './parts';

const STATES: Record<TemporalActivityState, string> = {
  scheduled: 'Waiting to start',
  started: 'Running',
  'cancel-requested': 'Being canceled',
  paused: 'Paused',
  'pause-requested': 'Being paused',
};

function attemptOf({ attempt, maximumAttempts }: TemporalPendingActivity) {
  return maximumAttempts ? `${attempt} of ${maximumAttempts}` : attempt;
}

/** What a run is waiting for. */
export function PendingActivities(props: {
  activities: TemporalPendingActivity[];
}) {
  return (
    <InfoCard title="Pending activities">
      <Flex direction="column" gap="5">
        {props.activities.map(activity => (
          <section
            key={activity.activityId}
            aria-label={`${activity.activityType} (${activity.activityId})`}
          >
            <Text as="h4" weight="bold">
              {activity.activityType}
            </Text>
            <Rows
              rows={[
                ['State', STATES[activity.state]],
                ['Activity ID', activity.activityId],
                ['Attempt', attemptOf(activity)],
                ['Last started', formatTime(activity.lastStartedTime)],
                ['Last heartbeat', formatTime(activity.lastHeartbeatTime)],
                ['Next attempt', formatTime(activity.nextAttemptTime)],
                [
                  'Last failure',
                  activity.lastFailure && (
                    <Failures failures={activity.lastFailure} />
                  ),
                ],
              ]}
            />
          </section>
        ))}
      </Flex>
    </InfoCard>
  );
}
