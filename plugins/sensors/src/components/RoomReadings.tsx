import { ResponseError } from '@backstage/errors';
import { Alert, Flex, Skeleton, Text } from '@backstage/ui';
import { RoomSectionProps } from '@beverts312/backstage-plugin-places-react';
import { SensorState } from '@beverts312/backstage-plugin-sensors-common';
import { useMemo } from 'react';
import { describeSensors } from '../describe';
import { LABELS, PLAN_MEASURES, PlanMeasure } from '../labels';
import { isSensorItem } from '../planItem';
import { SensorsSnapshot, useSensors } from '../useSensors';
import { useTemperatureUnit } from '../useTemperatureUnit';

const capitalize = (text: string) =>
  text.charAt(0).toLocaleUpperCase('en-US') + text.slice(1);

function MeasureRow(props: {
  measure: PlanMeasure;
  /** Those in the room that have a state. */
  sensors: { title: string; state: SensorState }[];
  staleAfterMs: number;
}) {
  const { measure, sensors, staleAfterMs } = props;
  const temperatureUnit = useTemperatureUnit();
  const describe = (states: SensorState[]) =>
    describeSensors(measure, states, {
      staleAfterMs,
      temperatureUnit,
      isLabelled: true,
    });
  const together = describe(sensors.map(({ state }) => state));
  const each = sensors.flatMap(({ title, state }) => {
    const text = describe([state])?.text;
    return text ? [{ title, text }] : [];
  });
  return (
    <div style={{ display: 'contents' }}>
      <dt>
        <Text color="secondary">{LABELS[measure]}</Text>
      </dt>
      <dd style={{ margin: 0 }}>
        <Text
          as="p"
          color={
            !together || together.tone === 'neutral' ? 'secondary' : 'primary'
          }
        >
          {together ? capitalize(together.text) : 'Not measured'}
        </Text>
        {each.map(({ title, text }) => (
          <Text key={title} as="p" variant="body-small" color="secondary">
            {each.length > 1 ? `${title}: ${text}` : title}
          </Text>
        ))}
      </dd>
    </div>
  );
}

function Content(props: {
  sensors: { ref: string; title: string }[];
  snapshot: SensorsSnapshot;
}) {
  const { states, staleAfterMs, error } = props.snapshot;
  const known = props.sensors.flatMap(({ ref, title }) => {
    const state = states?.get(ref);
    return state ? [{ title, state }] : [];
  });
  if (!states && !error) {
    return (
      <div role="status" aria-label="Loading readings">
        <Skeleton height={36} />
      </div>
    );
  }
  return (
    <Flex direction="column" gap="2">
      {error && (
        <Alert
          status="warning"
          icon
          role="status"
          title={
            states ? 'Could not get new readings' : 'Could not get the readings'
          }
        />
      )}
      {states && !known.length && (
        <Text color="secondary">The sensors here can't be read.</Text>
      )}
      {known.length > 0 && (
        <dl
          style={{
            display: 'grid',
            gridTemplateColumns: 'max-content 1fr',
            gap: 'var(--bui-space-2) var(--bui-space-4)',
            margin: 0,
          }}
        >
          {PLAN_MEASURES.map(measure => (
            <MeasureRow
              key={measure}
              measure={measure}
              sensors={known}
              staleAfterMs={staleAfterMs}
            />
          ))}
        </dl>
      )}
    </Flex>
  );
}

/**
 * The section of the room panel with what the sensors in it measure. There is
 * none for rooms without a sensor, or for users who may not see readings.
 */
export function RoomReadings({ room }: RoomSectionProps) {
  const sensors = useMemo(
    () => (room.items ?? []).filter(isSensorItem),
    [room.items],
  );
  const snapshot = useSensors(sensors);
  const { error } = snapshot;
  if (
    !sensors.length ||
    (error && ResponseError.is(error) && error.statusCode === 403)
  ) {
    return null;
  }
  return (
    <div>
      <Text as="h4" weight="bold">
        Readings
      </Text>
      <Content sensors={sensors} snapshot={snapshot} />
    </div>
  );
}
