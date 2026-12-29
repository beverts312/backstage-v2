import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  SensorReadings,
  SensorState,
} from '@beverts312/backstage-plugin-sensors-common';
import { screen, waitFor } from '@testing-library/react';
import { sensorsApiRef } from '../api';
import { RoomReadings } from './RoomReadings';

const HOUR = 60 * 60_000;
const before = (ms: number) => new Date(Date.now() - ms).toISOString();
const state = (readings: SensorReadings): SensorState => ({
  reachable: true,
  readings,
});

async function render(
  states: Record<string, SensorState | undefined>,
  error?: Error,
) {
  const getSensors = jest.fn(async (refs: string[]) => {
    if (error) {
      throw error;
    }
    return {
      staleAfterMs: 2 * HOUR,
      items: refs.map(entityRef => ({
        entityRef,
        state: states[entityRef],
      })),
    };
  });
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [sensorsApiRef, { getSensors, getSensor: jest.fn() }],
        mockApis.config(),
      ]}
    >
      <RoomReadings
        room={{
          ref: 'place:default/office',
          title: 'Office',
          items: [
            { ref: 'desk', title: 'Desk' },
            ...Object.keys(states).map(ref => ({
              ref,
              title: `Sensor ${ref}`,
              annotations: { 'sensors.beverts312.io/id': `fake/${ref}` },
            })),
          ],
        }}
      />
    </TestApiProvider>,
  );
  await waitFor(() =>
    expect(screen.queryByLabelText('Loading readings')).toBeNull(),
  );
  return { getSensors };
}

const definition = (term: string) =>
  screen.getByText(term).closest('dt')!.nextElementSibling;

describe('RoomReadings', () => {
  it('has all measures of several sensors, and each behind them', async () => {
    const { getSensors } = await render({
      a: state({
        temperature: { value: 20, observedAt: before(0) },
        humidity: { value: 40, observedAt: before(0) },
      }),
      b: state({
        temperature: { value: 23, observedAt: before(0) },
        motion: { detected: true, observedAt: before(0) },
      }),
    });
    expect(definition('Temperature')).toHaveTextContent(
      '21.5 °C, mean of 2 sensorsSensor a: 20.0 °CSensor b: 23.0 °C',
    );
    expect(definition('Humidity')).toHaveTextContent('40%Sensor a');
    expect(definition('Light')).toHaveTextContent('Not measured');
    expect(definition('Motion')).toHaveTextContent('Motion nowSensor b');
    expect(getSensors).toHaveBeenCalledTimes(1);
  });

  it('says when there are only stale ones', async () => {
    await render({
      a: state({ temperature: { value: 20, observedAt: before(72 * HOUR) } }),
    });
    expect(definition('Temperature')).toHaveTextContent(
      'Stale, last 20.0 °C 3 days ago',
    );
  });

  it('is not there without a sensor', async () => {
    const { getSensors } = await render({});
    expect(screen.queryByText('Readings')).toBeNull();
    expect(getSensors).not.toHaveBeenCalled();
  });

  it('is not there without permission', async () => {
    const error = await ResponseError.fromResponse(
      new Response(
        JSON.stringify({
          error: { name: 'NotAllowedError', message: 'no' },
          response: { statusCode: 403 },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await render({ a: undefined }, error);
    expect(screen.queryByText('Readings')).toBeNull();
  });

  it('says when it has nothing to show', async () => {
    await render({ a: undefined });
    expect(
      screen.getByText("The sensors here can't be read."),
    ).toBeInTheDocument();
  });

  it('says when the backend is away', async () => {
    await render({ a: undefined }, new Error('offline'));
    expect(screen.getByText('Could not get the readings')).toBeInTheDocument();
  });
});
