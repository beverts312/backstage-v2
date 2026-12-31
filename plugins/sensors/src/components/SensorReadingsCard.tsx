import { stringifyEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { useEntity } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Card,
  CardBody,
  CardHeader,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  formatReading,
  isStale,
  Measure,
  MEASURES,
  SENSOR_ID_ANNOTATION,
  SensorReadings,
  SensorResponse,
  TemperatureUnit,
} from '@beverts312/backstage-plugin-sensors-common';
import { LABELS } from '../labels';
import { ago } from '../ago';
import { useSensor } from '../useSensor';
import { useTemperatureUnit } from '../useTemperatureUnit';

function Time({ at }: { at: string }) {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? (
    <>{ago(at)}</>
  ) : (
    <time dateTime={at} title={date.toLocaleString()}>
      {ago(at)}
    </time>
  );
}

function valueOf(
  measure: Measure,
  readings: SensorReadings,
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

function Readings(props: { declared: unknown[]; sensor: SensorResponse }) {
  const { declared, sensor } = props;
  const { readings } = sensor.state;
  const temperatureUnit = useTemperatureUnit();
  const measures = MEASURES.filter(
    measure => readings[measure] || declared.includes(measure),
  );
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: 'var(--bui-space-3) var(--bui-space-6)',
        margin: 0,
      }}
    >
      {measures.map(measure => {
        const reading = readings[measure];
        const stale =
          reading !== undefined &&
          isStale(reading, { staleAfterMs: sensor.staleAfterMs });
        return (
          <div key={measure} style={{ display: 'contents' }}>
            <dt>
              <Text color="secondary">{LABELS[measure]}</Text>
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

function LoadError({ error }: { error: Error }) {
  // The backend's own message, rather than that a request failed.
  const message = ResponseError.is(error) ? error.cause.message : error.message;
  const status = ResponseError.is(error) ? error.statusCode : undefined;
  if (status === 403) {
    return (
      <Alert
        status="info"
        icon
        title="You are not allowed to see readings"
        description="They can show whether someone is home, so not everyone may."
      />
    );
  }
  if (status === 404) {
    return (
      <Alert
        status="warning"
        icon
        title="This sensor can't be read"
        description={message}
      />
    );
  }
  return (
    <Alert
      status="danger"
      icon
      role="alert"
      title="Could not get the readings"
      description={message}
    />
  );
}

/** What a sensor measures now. */
export function SensorContent(props: {
  entityRef: string;
  /** The entity's annotation. */
  id: string;
  /** What it could measure, to show also before there is a reading. */
  declared?: unknown[];
}) {
  const { entityRef, id, declared = [] } = props;
  const { sensor, error } = useSensor(entityRef, id);
  if (!sensor) {
    return error ? (
      <LoadError error={error} />
    ) : (
      <div role="status" aria-label="Loading">
        <Skeleton height={36} />
      </div>
    );
  }
  return (
    <Flex direction="column" gap="4">
      {error && (
        <Alert
          status="warning"
          icon
          role="status"
          title="Could not get new readings"
          description="These are from before. They update when Backstage can be reached again."
        />
      )}
      {!sensor.state.reachable && (
        <Alert
          status="warning"
          icon
          role="status"
          title="The sensor can't be reached"
          description="These are its last readings. Check its battery and connection."
        />
      )}
      <Readings declared={declared} sensor={sensor} />
    </Flex>
  );
}

/**
 * Entity page card with what a sensor measures now. Renders nothing for entities
 * without the sensor annotation.
 *
 * @public
 */
export function SensorReadingsCard() {
  const { entity } = useEntity();
  const id = entity.metadata.annotations?.[SENSOR_ID_ANNOTATION];
  if (id === undefined) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Readings
        </Text>
      </CardHeader>
      <CardBody>
        <SensorContent
          entityRef={stringifyEntityRef(entity)}
          id={id}
          declared={[entity.spec?.measures].flat()}
        />
      </CardBody>
    </Card>
  );
}
