import { Flex, Text } from '@backstage/ui';
import {
  formatReading,
  isStale,
  Measure,
  MEASURES,
  SensorReadings as Readings,
  TemperatureUnit,
} from '@beverts312/backstage-plugin-smart-home-common';
import { MEASURE_LABELS } from '../labels';
import { useTemperatureUnit } from '../useTemperatureUnit';
import { Time } from './Time';

function valueOf(
  measure: Measure,
  readings: Readings,
  temperatureUnit: TemperatureUnit,
) {
  if (measure === 'contact') {
    const { open, lastChangedAt } = readings.contact!;
    const value = open ? 'Open' : 'Closed';
    return lastChangedAt ? (
      <>
        {value}, changed <Time at={lastChangedAt} />
      </>
    ) : (
      value
    );
  }
  if (measure !== 'motion' && measure !== 'leak') {
    return formatReading(measure, readings[measure]!.value, {
      temperatureUnit,
    });
  }
  const { detected, lastDetectedAt } = readings[measure]!;
  if (detected) {
    return 'Detected';
  }
  return lastDetectedAt ? (
    <>
      None, last seen <Time at={lastDetectedAt} />
    </>
  ) : (
    'None'
  );
}

/**
 * What a sensor measures, and when that was last known to be right.
 *
 * @public
 */
export function SensorReadings(props: {
  /** Also shown while there is no reading yet. */
  measures: Measure[];
  readings: Readings;
  /** How old a reading may be. An older one is shown as stale. */
  staleAfterMs?: number;
  /** Used if `smartHome.temperatureUnit` isn't set. `celsius` by default. */
  defaultTemperatureUnit?: TemperatureUnit;
}) {
  const { measures, readings, staleAfterMs } = props;
  const temperatureUnit = useTemperatureUnit(props.defaultTemperatureUnit);
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: 'var(--bui-space-3) var(--bui-space-6)',
        margin: 0,
      }}
    >
      {MEASURES.filter(
        measure => readings[measure] || measures.includes(measure),
      ).map(measure => {
        const reading = readings[measure];
        const stale =
          reading !== undefined &&
          staleAfterMs !== undefined &&
          isStale(reading, { staleAfterMs });
        return (
          <div key={measure} style={{ display: 'contents' }}>
            <dt>
              <Text color="secondary">{MEASURE_LABELS[measure]}</Text>
            </dt>
            <dd style={{ margin: 0 }}>
              {reading ? (
                <Flex direction="column" gap="0.5">
                  <Text
                    variant="body-large"
                    color={stale ? 'secondary' : 'primary'}
                  >
                    {valueOf(measure, readings, temperatureUnit)}
                  </Text>
                  <Text
                    variant="body-small"
                    color={stale ? 'warning' : 'secondary'}
                  >
                    {stale ? 'Stale, observed ' : 'Observed '}
                    <Time at={reading.observedAt} />
                  </Text>
                </Flex>
              ) : (
                <Text color="secondary">No reading yet</Text>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
