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
  GoveeCapabilities,
  GoveeEvent,
  GoveeLightWithState,
  GoveeState,
  GoveeStateChange,
} from '@beverts312/backstage-plugin-govee-common';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { goveeApiRef } from '../api';
import { GoveeControlsCard } from './GoveeControlsCard';

const ID = 'AA:BB:CC:DD:EE:FF:00:01';
const DIMMABLE: GoveeCapabilities = { brightness: true, color: false };
const WHITE = { ...DIMMABLE, temperature: { min: 2700, max: 6500 } };
const COLOR = { ...WHITE, color: true };

const entity = (type = 'govee-light'): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'lamp',
    annotations: { 'govee.beverts312.io/device-id': ID },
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
    capabilities?: GoveeCapabilities;
    state?: Partial<GoveeState>;
    allowed?: boolean;
    loadError?: Error;
    entity?: Entity;
  } = {},
) {
  const { capabilities = COLOR, allowed = true } = options;
  const light: GoveeLightWithState = {
    deviceId: ID,
    name: 'Lamp',
    model: 'H6199',
    capabilities,
    state: { on: true, brightness: 60, reachable: true, ...options.state },
  };
  const backend = { light, loadError: options.loadError };
  const api = {
    getLight: jest.fn(async () => {
      if (backend.loadError) {
        throw backend.loadError;
      }
      return backend.light;
    }),
    changeState: jest.fn(async (_id: string, change: GoveeStateChange) => {
      const { state } = backend.light;
      backend.light = {
        ...backend.light,
        state: { ...state!, on: true, ...change },
      };
      return backend.light;
    }),
  };
  let emit: (event: GoveeEvent) => void = () => {};
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      emit = onMessage;
      return { unsubscribe: () => {} };
    },
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [goveeApiRef, api],
        [signalApiRef, signals],
        mockApis.permission({
          authorize: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
        }),
      ]}
    >
      <EntityProvider entity={options.entity ?? entity()}>
        {/* Permissions are cached, so give each test its own cache. */}
        <SWRConfig value={{ provider: () => new Map() }}>
          <GoveeControlsCard />
        </SWRConfig>
      </EntityProvider>
    </TestApiProvider>,
  );
  return {
    api,
    backend,
    sent: () => api.changeState.mock.calls.map(([, change]) => change),
    signal: (event: GoveeEvent) => act(async () => emit(event)),
  };
}

const power = () => screen.findByRole('switch', { name: 'On' });
const slider = (name: RegExp) => screen.queryByRole('slider', { name });
const color = () => screen.queryByLabelText<HTMLInputElement>('Color');

describe('GoveeControlsCard', () => {
  it.each([
    ['a dimmable light', DIMMABLE, false, false],
    ['a white light', WHITE, true, false],
    ['a color light', COLOR, true, true],
  ])(
    'has the controls that %s supports',
    async (_, capabilities, temperature, hasColor) => {
      await render({ capabilities });
      expect(await power()).toBeChecked();
      expect(slider(/Brightness/)).toHaveValue('60');
      expect(slider(/temperature/) !== null).toBe(temperature);
      expect(color() !== null).toBe(hasColor);
      expect(
        screen.getByText(/can take a minute or more to show/),
      ).toBeInTheDocument();
    },
  );

  it('works by keyboard', async () => {
    const { api } = await render({ state: { temperature: 2700 } });
    const user = userEvent.setup();
    const last = () => api.changeState.mock.lastCall;
    (await power()).focus();
    await user.keyboard(' ');
    await waitFor(() => expect(last()).toEqual([ID, { on: false }]));
    act(() => slider(/Brightness/)!.focus());
    await user.keyboard('{ArrowLeft}');
    await waitFor(() => expect(last()).toEqual([ID, { brightness: 59 }]));
    act(() => slider(/temperature/)!.focus());
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(last()).toEqual([ID, { temperature: 2750 }]));
  });

  it('sets a color', async () => {
    const { sent } = await render({ state: { color: '#ff0000' } });
    await power();
    expect(color()).toHaveValue('#ff0000');
    fireEvent.change(color()!, { target: { value: '#00ff00' } });
    await waitFor(() => expect(color()).toHaveValue('#00ff00'));
    expect(sent()).toEqual([{ color: '#00ff00' }]);
  });

  it('sends few requests while a slider is dragged, and the last value', async () => {
    jest.useFakeTimers({ advanceTimers: false });
    try {
      const { sent } = await render();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(100);
      });
      const brightness = slider(/Brightness/)!;
      // Two seconds, with a new value every 50 ms.
      for (let value = 59; value >= 20; value--) {
        fireEvent.change(brightness, { target: { value: String(value) } });
        await act(async () => {
          await jest.advanceTimersByTimeAsync(50);
        });
      }
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1_000);
      });
      expect(sent().length).toBeLessThanOrEqual(5);
      expect(sent().at(-1)).toEqual({ brightness: 20 });
      expect(brightness).toHaveValue('20');
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    [502, 'GoveeCommandError', 'Govee refused the change'],
    [429, 'GoveeRateLimitError', 'Try again in 60 seconds'],
  ])('undoes a change after a %s, and says why', async (status, name, text) => {
    const { api } = await render();
    api.changeState.mockRejectedValue(await failure(status, name, text));
    await userEvent.click(await power());
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(await power()).toBeChecked();
  });

  it('disables the controls for users who may only look', async () => {
    await render({ allowed: false });
    expect(await screen.findByText(/but not control it/)).toBeInTheDocument();
    expect(await power()).toBeDisabled();
    expect(slider(/Brightness/)).toBeDisabled();
    expect(slider(/temperature/)).toBeDisabled();
    expect(color()).toBeDisabled();
  });

  it('disables the controls of a light that is offline', async () => {
    await render({ state: { reachable: false } });
    expect(await screen.findByText('Not reachable')).toBeInTheDocument();
    expect(await power()).toBeDisabled();
    expect(color()).toBeDisabled();
  });

  it.each([
    [403, 'You are not allowed to see this'],
    [404, 'Not found in the Govee account'],
    [429, 'Too many requests'],
    [500, 'Could not get the state'],
    [503, 'Govee is not available'],
  ])('explains a %s, and recovers', async (status, title) => {
    const { backend, signal } = await render({
      loadError: await failure(status, 'Error', 'x'),
    });
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText(/can take a minute/)).not.toBeInTheDocument();
    backend.loadError = undefined;
    await signal({ type: 'lights' });
    expect(await power()).toBeChecked();
  });

  it('follows signals about this light only', async () => {
    const { api, backend, signal } = await render();
    await power();
    backend.light = {
      ...backend.light,
      state: { on: false, brightness: 60, reachable: true },
    };
    api.getLight.mockClear();
    await signal({ type: 'state', deviceIds: ['other'] });
    expect(api.getLight).not.toHaveBeenCalled();
    await signal({ type: 'state', deviceIds: ['other', ID] });
    await waitFor(async () => expect(await power()).not.toBeChecked());
  });

  it('has the MAC address and device ID, also without a state', async () => {
    await render({ loadError: await failure(503, 'Error', 'x') });
    expect(await screen.findByText('Bluetooth MAC')).toBeInTheDocument();
    expect(screen.getByText('CC:DD:EE:FF:00:01')).toBeInTheDocument();
    expect(screen.getByText(ID)).toBeInTheDocument();
  });

  it('renders nothing for other entities', async () => {
    await render({ entity: entity('hue-light') });
    expect(screen.queryByText('Controls')).not.toBeInTheDocument();
  });
});
