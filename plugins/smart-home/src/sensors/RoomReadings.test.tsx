import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  DeviceProblem,
  SensorReadings,
} from '@beverts312/backstage-plugin-smart-home-common';
import { smartHomeApiRef } from '@beverts312/backstage-plugin-smart-home-react';
import { act, screen, waitFor } from '@testing-library/react';
import { SensorState } from './describe';
import { RoomReadings } from './RoomReadings';

const HOUR = 60 * 60_000;
const before = (ms: number) => new Date(Date.now() - ms).toISOString();
const state = (readings: SensorReadings): SensorState => ({
  reachable: true,
  readings,
});

/** By name: what a sensor has, why it has none, or that it is something else. */
type Devices = Record<string, SensorState | DeviceProblem['reason'] | 'lamp'>;

async function render(devices: Devices, error?: Error) {
  const getDevices = jest.fn(async (refs: string[], _options?: object) => {
    if (error) {
      throw error;
    }
    return refs.map(entityRef => {
      const device = devices[entityRef.split('/')[1]];
      if (device === 'lamp') {
        return { entityRef };
      }
      return typeof device === 'string'
        ? { entityRef, problem: { reason: device, message: 'No' } }
        : {
            entityRef,
            staleAfterMs: 2 * HOUR,
            state: { reachable: device.reachable, sensor: device.readings },
          };
    });
  });
  const { unmount } = await renderInTestApp(
    <TestApiProvider
      apis={[[smartHomeApiRef, { getDevices } as any], mockApis.config()]}
    >
      <RoomReadings
        room={{
          ref: 'place:default/office',
          title: 'Office',
          items: [
            { ref: 'resource:default/desk', title: 'Desk' },
            ...Object.keys(devices).map(name => ({
              ref: `device:default/${name}`,
              title: `Sensor ${name}`,
            })),
          ],
        }}
      />
    </TestApiProvider>,
  );
  if (Object.keys(devices).length) {
    await waitFor(() => expect(getDevices).toHaveBeenCalled());
    await act(async () => {});
  }
  return { getDevices, unmount };
}

const definition = (term: string) =>
  screen.getByText(term).closest('dt')!.nextElementSibling;

describe('RoomReadings', () => {
  it('has all measures of several sensors, and each behind them', async () => {
    const { getDevices } = await render({
      a: state({
        temperature: { value: 20, observedAt: before(0) },
        humidity: { value: 40, observedAt: before(0) },
      }),
      b: state({
        temperature: { value: 23, observedAt: before(0) },
        motion: { detected: true, observedAt: before(0) },
      }),
      lamp: 'lamp',
    });
    expect(definition('Temperature')).toHaveTextContent(
      '21.5 °C, mean of 2 sensorsSensor a: 20.0 °CSensor b: 23.0 °C',
    );
    expect(definition('Humidity')).toHaveTextContent('40%Sensor a');
    expect(definition('Light')).toHaveTextContent('Not measured');
    expect(definition('Motion')).toHaveTextContent('Motion nowSensor b');
    expect(getDevices.mock.calls).toEqual([
      [
        ['device:default/a', 'device:default/b', 'device:default/lamp'],
        { capabilities: ['sensor'] },
      ],
    ]);
    expect(screen.queryByText(/Sensor lamp/)).toBeNull();
  });

  it('has doors and leaks only where something measures them', async () => {
    const { unmount } = await render({
      a: state({ contact: { open: true, observedAt: before(0) } }),
    });
    expect(definition('Doors and windows')).toHaveTextContent('OpenSensor a');
    expect(screen.queryByText('Leaks')).toBeNull();
    unmount();

    await render({
      a: state({ leak: { detected: true, observedAt: before(0) } }),
    });
    expect(definition('Leaks')).toHaveTextContent('Leak nowSensor a');
    expect(screen.queryByText('Doors and windows')).toBeNull();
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
    const { getDevices } = await render({});
    expect(screen.queryByText('Readings')).toBeNull();
    expect(getDevices).not.toHaveBeenCalled();
  });

  it('is not there for devices that are no sensors', async () => {
    await render({ a: 'lamp' });
    expect(screen.queryByText('Readings')).toBeNull();
  });

  it('is not there for who may see lights, but not sensors', async () => {
    await render({ a: 'not-allowed', b: 'lamp' });
    expect(screen.queryByText('Readings')).toBeNull();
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
    await render({ a: 'lamp' }, error);
    expect(screen.queryByText('Readings')).toBeNull();
  });

  it('says when it has nothing to show', async () => {
    await render({ a: 'no-provider' });
    expect(
      screen.getByText("The sensors here can't be read."),
    ).toBeInTheDocument();
  });

  it('says when the backend is away', async () => {
    await render({ a: 'lamp' }, new Error('offline'));
    expect(screen.getByText('Could not get the readings')).toBeInTheDocument();
  });
});
