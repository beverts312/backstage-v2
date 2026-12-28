import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  applyNestStateChange,
  NestEvent,
  NestState,
  NestStateChange,
  NestThermostatWithState,
} from '@beverts312/backstage-plugin-nest-common';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { nestApiRef } from '../api';
import { NestControlsCard } from './NestControlsCard';

const ID = 'Fake-Id';

const entity = (type = 'nest-thermostat'): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'hall',
    annotations: { 'nest.beverts312.io/device-id': ID },
  },
  spec: { type },
});

async function failure(status: number, name: string, message: string) {
  return ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name, message },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );
}

async function render(
  options: {
    thermostat?: Partial<NestThermostatWithState>;
    state?: Partial<NestState>;
    allowed?: boolean;
    loadError?: Error;
    entity?: Entity;
  } = {},
) {
  const { allowed = true } = options;
  const thermostat: NestThermostatWithState = {
    type: 'thermostat',
    deviceId: ID,
    name: 'Hall',
    scale: 'celsius',
    modes: ['heat', 'cool', 'heat-cool', 'off'],
    eco: true,
    limits: { minCelsius: 10, maxCelsius: 30 },
    ...options.thermostat,
    state: {
      reachable: true,
      temperatureCelsius: 19.3,
      humidityPercent: 41,
      mode: 'heat',
      eco: false,
      hvac: 'heating',
      heatCelsius: 20,
      ...options.state,
    },
  };
  const backend = { thermostat, loadError: options.loadError };
  const api = {
    listThermostats: jest.fn(),
    getThermostat: jest.fn(async () => {
      if (backend.loadError) {
        throw backend.loadError;
      }
      return backend.thermostat;
    }),
    changeState: jest.fn(async (_id: string, change: NestStateChange) => {
      const { state } = backend.thermostat;
      backend.thermostat = {
        ...backend.thermostat,
        state: applyNestStateChange(state, change),
      };
      return backend.thermostat;
    }),
  };
  let emit: (event: NestEvent) => void = () => {};
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      emit = onMessage;
      return { unsubscribe: () => {} };
    },
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [nestApiRef, api],
        [signalApiRef, signals],
        mockApis.permission({
          authorize: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
        }),
      ]}
    >
      <EntityProvider entity={options.entity ?? entity()}>
        {/* Permissions are cached, so give each test its own cache. */}
        <SWRConfig value={{ provider: () => new Map() }}>
          <NestControlsCard />
        </SWRConfig>
      </EntityProvider>
    </TestApiProvider>,
  );
  return {
    api,
    backend,
    sent: () => api.changeState.mock.calls.map(([, change]) => change),
    signal: (event: NestEvent) => act(async () => emit(event)),
  };
}

const target = (name: 'Heat to' | 'Cool to') =>
  within(screen.getByRole('group', { name }));
const button = (name: string) => screen.getByRole('button', { name });
const mode = (name: string) => screen.findByRole('radio', { name });
const eco = () => screen.findByRole('switch', { name: 'Eco' });
const allButtons = () => [
  ...screen.queryAllByRole('button'),
  ...screen.queryAllByRole('radio'),
  ...screen.queryAllByRole('switch'),
];

describe('NestControlsCard', () => {
  it('shows what the thermostat reports, in °C', async () => {
    await render();
    expect(await screen.findByText('19.5 °C')).toBeInTheDocument();
    expect(screen.getByText('41% humidity · Heating now')).toBeInTheDocument();
    expect(target('Heat to').getByText('20 °C')).toBeInTheDocument();
    expect(screen.queryByText('Cool to')).not.toBeInTheDocument();
    expect(await mode('Heat')).toBeChecked();
    expect(await eco()).not.toBeChecked();
  });

  it('follows the unit of the thermostat, one degree at a time', async () => {
    const { sent } = await render({ thermostat: { scale: 'fahrenheit' } });
    expect(await screen.findByText('67 °F')).toBeInTheDocument();
    expect(target('Heat to').getByText('68 °F')).toBeInTheDocument();
    await userEvent.click(button('Heat to: higher'));
    expect(target('Heat to').getByText('69 °F')).toBeInTheDocument();
    await waitFor(() => expect(sent()).toHaveLength(1), { timeout: 3_000 });
    expect(sent()[0].heatCelsius).toBeCloseTo(20.556, 3);
  });

  it('sends one command for quick clicks, with the last value', async () => {
    jest.useFakeTimers({ advanceTimers: false });
    try {
      const { sent } = await render();
      await act(() => jest.advanceTimersByTimeAsync(100));
      for (let i = 0; i < 5; i++) {
        fireEvent.click(button('Heat to: higher'));
        await act(() => jest.advanceTimersByTimeAsync(200));
      }
      expect(target('Heat to').getByText('22.5 °C')).toBeInTheDocument();
      expect(sent()).toEqual([]);
      await act(() => jest.advanceTimersByTimeAsync(5_000));
      expect(sent()).toEqual([{ heatCelsius: 22.5 }]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('has two targets in heat and cool, which stay apart', async () => {
    const { sent } = await render({
      state: { mode: 'heat-cool', heatCelsius: 20, coolCelsius: 21 },
    });
    expect(await mode('Heat and cool')).toBeChecked();
    expect(target('Cool to').getByText('21 °C')).toBeInTheDocument();
    await userEvent.click(button('Heat to: higher'));
    expect(button('Heat to: higher')).toBeDisabled();
    expect(button('Cool to: lower')).toBeDisabled();
    await userEvent.click(button('Cool to: higher'));
    await waitFor(
      () => expect(sent()).toEqual([{ heatCelsius: 20.5, coolCelsius: 21.5 }]),
      { timeout: 3_000 },
    );
  });

  it('stops at the limits', async () => {
    await render({
      thermostat: { scale: 'fahrenheit' },
      state: { heatCelsius: 9.9953 },
    });
    expect(await screen.findByText('50 °F')).toBeInTheDocument();
    await waitFor(() => expect(button('Heat to: higher')).toBeEnabled());
    expect(button('Heat to: lower')).toBeDisabled();
  });

  it('works by keyboard', async () => {
    const { sent } = await render();
    const user = userEvent.setup();
    await waitFor(() => expect(button('Heat to: lower')).toBeEnabled());
    act(() => button('Heat to: lower').focus());
    await user.tab();
    expect(button('Heat to: higher')).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.tab();
    expect(await mode('Heat')).toHaveFocus();
    await user.tab();
    expect(await eco()).toHaveFocus();
    await waitFor(() => expect(sent()).toEqual([{ heatCelsius: 20.5 }]), {
      timeout: 3_000,
    });
    await user.keyboard(' ');
    await waitFor(() => expect(sent()[1]).toEqual({ eco: true }), {
      timeout: 3_000,
    });
  });

  it('changes the mode, and waits for its temperature', async () => {
    const { sent, backend, signal } = await render();
    await waitFor(async () => expect(await mode('Cool')).toBeEnabled());
    await userEvent.click(await mode('Cool'));
    expect(await mode('Cool')).toBeChecked();
    expect(screen.getByText(/Waiting for the temperature/)).toBeInTheDocument();
    await waitFor(() => expect(sent()).toEqual([{ mode: 'cool' }]), {
      timeout: 3_000,
    });
    backend.thermostat = {
      ...backend.thermostat,
      state: { ...backend.thermostat.state, coolCelsius: 25 },
    };
    await signal({ type: 'state', deviceIds: [ID] });
    await waitFor(() =>
      expect(target('Cool to').getByText('25 °C')).toBeInTheDocument(),
    );
  });

  it('says why there is no temperature to set while it is off', async () => {
    await render({ state: { mode: 'off', heatCelsius: undefined } });
    expect(await screen.findByText(/The thermostat is off/)).toBeVisible();
    expect(screen.queryByText('Heat to')).not.toBeInTheDocument();
    await waitFor(async () => expect(await mode('Heat')).toBeEnabled());
  });

  it('says why the temperature cannot be set in eco', async () => {
    await render({ state: { eco: true, heatCelsius: 10 } });
    expect(await screen.findByText(/Eco keeps its own/)).toBeVisible();
    await waitFor(async () => expect(await eco()).toBeEnabled());
    expect(target('Heat to').getByText('10 °C')).toBeInTheDocument();
    expect(button('Heat to: higher')).toBeDisabled();
  });

  it.each([
    [
      { mode: 'off' as const, heatCelsius: undefined },
      'The thermostat is off.',
    ],
    [{ eco: true }, 'Eco keeps its own temperatures.'],
  ])('gives no advice that cannot be followed for %j', async (state, text) => {
    await render({ state, allowed: false });
    expect(await screen.findByText(text)).toBeVisible();
  });

  it('only has what the thermostat supports', async () => {
    await render({ thermostat: { modes: ['heat', 'off'], eco: false } });
    expect(await screen.findAllByRole('radio')).toHaveLength(2);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it.each([
    [502, 'NestCommandError', 'Nest refused the change'],
    [429, 'NestRateLimitError', 'Try again in 60 seconds'],
  ])('undoes a change after a %s, and says why', async (status, name, text) => {
    const { api } = await render();
    api.changeState.mockRejectedValue(await failure(status, name, text));
    await waitFor(async () => expect(await eco()).toBeEnabled());
    await userEvent.click(await eco());
    expect(await eco()).toBeChecked();
    expect(
      await screen.findByRole('alert', {}, { timeout: 3_000 }),
    ).toHaveTextContent(text);
    expect(await eco()).not.toBeChecked();
  });

  it('disables the controls for users who may only look', async () => {
    await render({ allowed: false });
    expect(await screen.findByText(/but not control it/)).toBeInTheDocument();
    expect(screen.getByText('19.5 °C')).toBeInTheDocument();
    expect(allButtons()).toHaveLength(7);
    allButtons().forEach(control => expect(control).toBeDisabled());
  });

  it('disables the controls of a thermostat that is offline', async () => {
    await render({ state: { reachable: false } });
    expect(
      await screen.findByText('The thermostat is offline'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Heating now/)).not.toBeInTheDocument();
    allButtons().forEach(control => expect(control).toBeDisabled());
  });

  it.each([
    [403, 'You are not allowed to see this'],
    [404, 'Not found in the Nest account'],
    [429, 'Too many requests'],
    [500, 'Could not get the state'],
    [503, 'Nest is not available'],
  ])('explains a %s, and recovers', async (status, title) => {
    const { backend, signal } = await render({
      loadError: await failure(status, 'Error', 'x'),
    });
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(allButtons()).toEqual([]);
    backend.loadError = undefined;
    await signal({ type: 'devices' });
    expect(await screen.findByText('19.5 °C')).toBeInTheDocument();
  });

  it('follows signals about this thermostat only', async () => {
    const { api, backend, signal } = await render();
    await screen.findByText('19.5 °C');
    backend.thermostat = {
      ...backend.thermostat,
      state: { ...backend.thermostat.state, temperatureCelsius: 22 },
    };
    api.getThermostat.mockClear();
    await signal({ type: 'state', deviceIds: ['other'] });
    expect(api.getThermostat).not.toHaveBeenCalled();
    await signal({ type: 'state', deviceIds: ['other', ID] });
    expect(await screen.findByText('22 °C')).toBeInTheDocument();
  });

  it('renders nothing for other entities', async () => {
    await render({ entity: entity('hue-light') });
    expect(screen.queryByText('Thermostat')).not.toBeInTheDocument();
  });
});
