import { configApiRef, useApi } from '@backstage/frontend-plugin-api';
import { Flex, Text } from '@backstage/ui';
import {
  formatReading,
  Measure,
  MEASURES,
  SensorReadings as Readings,
  TemperatureUnit,
} from '@beverts312/backstage-plugin-smart-home-common';
import { Time } from './Time';

const LABELS: Record<Measure, string> = {
  temperature: 'Temperature',
  humidity: 'Humidity',
  light: 'Light',
  motion: 'Motion',
  contact: 'Contact',
  leak: 'Leak',
};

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
  /** Used if `smartHome.temperatureUnit` isn't set. `celsius` by default. */
  defaultTemperatureUnit?: TemperatureUnit;
}) {
  const { measures, readings, defaultTemperatureUnit = 'celsius' } = props;
  const configured = useApi(configApiRef).getOptionalString(
    'smartHome.temperatureUnit',
  );
  const temperatureUnit =
    configured === 'celsius' || configured === 'fahrenheit'
      ? configured
      : defaultTemperatureUnit;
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
        return (
          <div key={measure} style={{ display: 'contents' }}>
            <dt>
              <Text color="secondary">{LABELS[measure]}</Text>
            </dt>
            <dd style={{ margin: 0 }}>
              {reading ? (
                <Flex direction="column" gap="0.5">
                  <Text variant="body-large">
                    {valueOf(measure, readings, temperatureUnit)}
                  </Text>
                  <Text variant="body-small" color="secondary">
                    Observed <Time at={reading.observedAt} />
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
