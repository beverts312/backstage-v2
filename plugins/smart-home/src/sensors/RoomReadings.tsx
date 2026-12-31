import { Alert, Flex, Text } from '@backstage/ui';
import { RoomSectionProps } from '@beverts312/backstage-plugin-places-react';
import {
  MEASURE_LABELS,
  useTemperatureUnit,
} from '@beverts312/backstage-plugin-smart-home-react';
import { useMemo } from 'react';
import { isDeviceItem } from '../planItem';
import { describeSensors, SensorState } from './describe';
import { PLAN_MEASURES, PlanMeasure } from './measures';
import { useSensors } from './useSensors';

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
        <Text color="secondary">{MEASURE_LABELS[measure]}</Text>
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

/**
 * The section of the room panel with what the sensors in it measure. There is none for
 * rooms without a sensor, or for users who may not see readings.
 */
export function RoomReadings({ room }: RoomSectionProps) {
  const devices = useMemo(
    () => (room.items ?? []).filter(isDeviceItem),
    [room.items],
  );
  const { broken, error, staleAfterMs, states } = useSensors(devices);
  const sensors = devices.flatMap(({ ref, title }) => {
    const state = states?.get(ref);
    return state ? [{ title, state }] : [];
  });
  // Until it is loaded, it isn't known whether any of the devices is a sensor.
  if (!sensors.length && !broken.size && (states || !error)) {
    return null;
  }
  return (
    <div>
      <Text as="h4" weight="bold">
        Readings
      </Text>
      <Flex direction="column" gap="2">
        {error && (
          <Alert
            status="warning"
            icon
            role="status"
            title={
              states
                ? 'Could not get new readings'
                : 'Could not get the readings'
            }
          />
        )}
        {!sensors.length && states && (
          <Text color="secondary">The sensors here can't be read.</Text>
        )}
        {sensors.length > 0 && (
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
                sensors={sensors}
                staleAfterMs={staleAfterMs}
              />
            ))}
          </dl>
        )}
      </Flex>
    </div>
  );
}
