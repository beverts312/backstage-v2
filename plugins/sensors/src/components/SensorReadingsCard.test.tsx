import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  Measure,
  SensorsEvent,
  SensorState,
} from '@beverts312/backstage-plugin-sensors-common';
import { act, screen, waitFor } from '@testing-library/react';
import { sensorsApiRef } from '../api';
import { SensorReadingsCard } from './SensorReadingsCard';

const ID = 'fake/all';
const HOUR = 60 * 60_000;
const before = (ms: number) => new Date(Date.now() - ms).toISOString();

const entity = (measures: Measure[]): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'office-sensor',
    annotations: { 'sensors.beverts312.io/id': ID },
  },
  spec: { type: 'sensor', measures },
});

async function failure(status: number, message: string) {
  return ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'Error', message },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );
}

async function render(options: {
  entity: Entity;
  readings?: SensorState['readings'];
  reachable?: boolean;
  error?: Error;
  config?: object;
}) {
  const backend = {
    error: options.error,
    state: {
      reachable: options.reachable ?? true,
      readings: options.readings ?? {},
    },
  };
  const getSensor = jest.fn(async () => {
    if (backend.error) {
      throw backend.error;
    }
    return { staleAfterMs: 2 * HOUR, state: backend.state };
  });
  let emit: (event: SensorsEvent) => void = () => {};
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      emit = onMessage;
      return { unsubscribe: () => {} };
    },
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [sensorsApiRef, { getSensor, getSensors: jest.fn() }],
        [signalApiRef, signals],
        mockApis.config({ data: { sensors: options.config ?? {} } }),
      ]}
    >
      <EntityProvider entity={options.entity}>
        <SensorReadingsCard />
      </EntityProvider>
    </TestApiProvider>,
  );
  await waitFor(() =>
    expect(screen.queryByLabelText('Loading')).not.toBeInTheDocument(),
  );
  return {
    backend,
    getSensor,
    signal: (...sensorIds: string[]) =>
      act(async () => emit({ type: 'state', sensorIds })),
  };
}

const definition = (term: string) =>
  screen.getByText(term).closest('dt')!.nextElementSibling;

describe('SensorReadingsCard', () => {
  it('shows everything that a sensor measures', async () => {
    await render({
      entity: entity(['temperature', 'humidity', 'light', 'motion']),
      readings: {
        temperature: { value: 21.46, observedAt: before(0) },
        humidity: { value: 45, observedAt: before(5 * 60_000) },
        light: { value: 320, observedAt: before(0) },
        motion: { detected: true, observedAt: before(0) },
      },
    });
    expect(definition('Temperature')).toHaveTextContent(
      '21.5 °CObserved just now',
    );
    expect(definition('Humidity')).toHaveTextContent(
      '45%Observed 5 minutes ago',
    );
    expect(definition('Light')).toHaveTextContent('320 lx');
    expect(definition('Motion')).toHaveTextContent('Detected');
    expect(screen.queryByText(/Stale/)).not.toBeInTheDocument();
  });

  it('shows whether a door is open, and whether there is a leak', async () => {
    await render({
      entity: entity(['contact', 'leak']),
      readings: {
        contact: {
          open: true,
          lastChangedAt: before(3 * HOUR),
          observedAt: before(0),
        },
        leak: { detected: false, observedAt: before(3 * HOUR) },
      },
    });
    expect(definition('Contact')).toHaveTextContent(
      'Open, changed 3 hours ago',
    );
    // Nobody knows whether it is still dry.
    expect(definition('Leak')).toHaveTextContent(
      'NoneStale, observed 3 hours ago',
    );
  });

  it('shows only what it measures, also before there is a reading', async () => {
    await render({
      entity: entity(['temperature', 'motion']),
      readings: {
        motion: {
          detected: false,
          lastDetectedAt: before(3 * HOUR),
          observedAt: before(0),
        },
      },
    });
    expect(definition('Temperature')).toHaveTextContent('No reading yet');
    expect(definition('Motion')).toHaveTextContent(
      'None, last seen 3 hours ago',
    );
    expect(screen.queryByText('Humidity')).not.toBeInTheDocument();
    expect(screen.queryByText('Light')).not.toBeInTheDocument();
  });

  it('says which readings are stale', async () => {
    await render({
      entity: entity(['temperature', 'humidity']),
      readings: {
        temperature: { value: 20, observedAt: before(72 * HOUR) },
        humidity: { value: 40, observedAt: before(HOUR) },
      },
    });
    expect(definition('Temperature')).toHaveTextContent(
      'Stale, observed 3 days ago',
    );
    expect(definition('Humidity')).not.toHaveTextContent('Stale');
  });

  it('keeps the last readings of a sensor that is out of reach', async () => {
    await render({
      entity: entity(['temperature']),
      readings: { temperature: { value: 20, observedAt: before(HOUR) } },
      reachable: false,
    });
    expect(screen.getByText("The sensor can't be reached")).toBeInTheDocument();
    expect(definition('Temperature')).toHaveTextContent('20.0 °C');
  });

  it('shows °F if configured', async () => {
    await render({
      entity: entity(['temperature']),
      readings: { temperature: { value: 21.5, observedAt: before(0) } },
      config: { temperatureUnit: 'fahrenheit' },
    });
    expect(definition('Temperature')).toHaveTextContent('71 °F');
  });

  it('follows signals about its own sensor', async () => {
    const { backend, getSensor, signal } = await render({
      entity: entity(['temperature']),
      readings: { temperature: { value: 20, observedAt: before(0) } },
    });
    backend.state = {
      reachable: true,
      readings: { temperature: { value: 30, observedAt: before(0) } },
    };
    await signal('fake/other');
    expect(getSensor).toHaveBeenCalledTimes(1);
    await signal('fake/other', ID);
    expect(definition('Temperature')).toHaveTextContent('30.0 °C');
  });

  it('says so without permission, which is no error', async () => {
    await render({
      entity: entity(['temperature']),
      error: await failure(403, 'no'),
    });
    expect(
      screen.getByText('You are not allowed to see readings'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Temperature')).not.toBeInTheDocument();
  });

  it('gives the reason why a sensor has no state', async () => {
    await render({
      entity: entity(['temperature']),
      error: await failure(404, "No provider 'fake'"),
    });
    expect(screen.getByText("No provider 'fake'")).toBeInTheDocument();
  });

  it('keeps readings while the backend is away, unless it refuses', async () => {
    const { backend, signal } = await render({
      entity: entity(['temperature']),
      readings: { temperature: { value: 20, observedAt: before(0) } },
    });
    backend.error = new Error('offline');
    await signal(ID);
    expect(screen.getByText('Could not get new readings')).toBeInTheDocument();
    expect(definition('Temperature')).toHaveTextContent('20.0 °C');
    backend.error = await failure(403, 'no');
    await signal(ID);
    expect(screen.queryByText('Temperature')).not.toBeInTheDocument();
    backend.error = undefined;
    await signal(ID);
    expect(definition('Temperature')).toHaveTextContent('20.0 °C');
    expect(
      screen.queryByText('Could not get new readings'),
    ).not.toBeInTheDocument();
  });

  it('gives an error if there is nothing to show', async () => {
    await render({
      entity: entity(['temperature']),
      error: new Error('offline'),
    });
    expect(screen.getByRole('alert')).toHaveTextContent('offline');
  });

  it('is only for entities with a sensor', async () => {
    const { getSensor } = await render({
      entity: { ...entity([]), metadata: { name: 'desk' } },
    });
    expect(screen.queryByText('Readings')).not.toBeInTheDocument();
    expect(getSensor).not.toHaveBeenCalled();
  });
});
