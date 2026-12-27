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
  HueCapabilities,
  HueEvent,
  HueResourceWithState,
  HueState,
  HueStateChange,
} from '@beverts312/backstage-plugin-hue-common';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { hueApiRef } from '../api';
import { HueControlsCard } from './HueControlsCard';

const PLUG: HueCapabilities = { brightness: false, color: false };
const DIMMABLE: HueCapabilities = { brightness: true, color: false };
const WHITE = { ...DIMMABLE, temperature: { min: 2203, max: 6536 } };
const COLOR = { ...WHITE, color: true };

const entity = (type = 'hue-light'): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'lamp',
    annotations: {
      'hue.beverts312.io/bridge': 'home',
      'hue.beverts312.io/resource-id': 'lamp',
    },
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
    type?: 'light' | 'room';
    capabilities?: HueCapabilities;
    state?: Partial<HueState>;
    allowed?: boolean;
    loadError?: Error;
    entity?: Entity;
  } = {},
) {
  const { type = 'light', capabilities = COLOR, allowed = true } = options;
  const resource: HueResourceWithState = {
    bridge: 'home',
    resourceId: 'lamp',
    type,
    name: 'Lamp',
    capabilities,
    state: { on: true, brightness: 60, reachable: true, ...options.state },
  };
  const backend = { resource, loadError: options.loadError };
  const api = {
    getResource: jest.fn(async () => {
      if (backend.loadError) {
        throw backend.loadError;
      }
      return backend.resource;
    }),
    changeState: jest.fn(async (_target: object, change: HueStateChange) => {
      const { state } = backend.resource;
      backend.resource = {
        ...backend.resource,
        state: { ...state!, on: true, ...change },
      };
      return backend.resource;
    }),
  };
  let emit: (event: HueEvent) => void = () => {};
  const unsubscribe = jest.fn();
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      emit = onMessage;
      return { unsubscribe };
    },
  };
  const view = await renderInTestApp(
    <TestApiProvider
      apis={[
        [hueApiRef, api],
        [signalApiRef, signals],
        mockApis.permission({
          authorize: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
        }),
      ]}
    >
      <EntityProvider entity={options.entity ?? entity(`hue-${type}`)}>
        {/* Permissions are cached, so give each test its own cache. */}
        <SWRConfig value={{ provider: () => new Map() }}>
          <HueControlsCard />
        </SWRConfig>
      </EntityProvider>
    </TestApiProvider>,
  );
  return {
    ...view,
    api,
    backend,
    unsubscribe,
    signal: (event: HueEvent) => act(async () => emit(event)),
  };
}

const power = () => screen.findByRole('switch', { name: 'On' });
const slider = (name: RegExp) => screen.queryByRole('slider', { name });
const color = () => screen.queryByLabelText<HTMLInputElement>('Color');

describe('HueControlsCard', () => {
  it.each([
    ['a plug', PLUG, false, false, false],
    ['a dimmable light', DIMMABLE, true, false, false],
    ['a white light', WHITE, true, true, false],
    ['a color light', COLOR, true, true, true],
  ])(
    'has the controls that %s supports',
    async (_, capabilities, brightness, temperature, hasColor) => {
      await render({ capabilities });
      expect(await power()).toBeChecked();
      expect(slider(/Brightness/) !== null).toBe(brightness);
      expect(slider(/temperature/) !== null).toBe(temperature);
      expect(color() !== null).toBe(hasColor);
    },
  );

  it('shows the state', async () => {
    await render({ state: { on: false, brightness: 42.4, temperature: 2700 } });
    expect(await power()).not.toBeChecked();
    expect(slider(/Brightness/)).toHaveValue('42');
    expect(screen.getByText('42%')).toBeInTheDocument();
    expect(slider(/temperature/)).toHaveValue('2700');
    expect(screen.getByText(/Moving this turns it on/)).toBeInTheDocument();
  });

  it('works by keyboard', async () => {
    const { api } = await render({ state: { temperature: 2700 } });
    const user = userEvent.setup();
    (await power()).focus();
    await user.keyboard(' ');
    await waitFor(() =>
      expect(api.changeState.mock.lastCall?.[1]).toEqual({ on: false }),
    );
    act(() => slider(/Brightness/)!.focus());
    await user.keyboard('{ArrowLeft}');
    await waitFor(() =>
      expect(api.changeState.mock.lastCall?.[1]).toEqual({ brightness: 59 }),
    );
    expect(await power()).toBeChecked();
    act(() => slider(/temperature/)!.focus());
    await user.keyboard('{ArrowRight}');
    await waitFor(() =>
      expect(api.changeState.mock.lastCall?.[1]).toEqual({ temperature: 2750 }),
    );
  });

  it('sets a color', async () => {
    const { api } = await render({ state: { color: '#ff0000' } });
    await power();
    expect(color()).toHaveValue('#ff0000');
    fireEvent.change(color()!, { target: { value: '#00ff00' } });
    await waitFor(() => expect(color()).toHaveValue('#00ff00'));
    expect(api.changeState).toHaveBeenCalledWith(
      { bridge: 'home', resourceId: 'lamp' },
      { color: '#00ff00' },
    );
  });

  it('keeps what was set on a room, whose state has no color', async () => {
    const { api, backend } = await render({ type: 'room' });
    await power();
    expect(screen.getByText(/Lights may differ/)).toBeInTheDocument();
    api.changeState.mockResolvedValue(backend.resource);
    fireEvent.change(color()!, { target: { value: '#00ff00' } });
    await waitFor(() => expect(api.changeState).toHaveBeenCalled());
    await act(async () => {});
    expect(color()).toHaveValue('#00ff00');
    expect(screen.getByText(/apply to every light/)).toBeInTheDocument();
  });

  it('rolls back a change that failed, and says why', async () => {
    const { api } = await render();
    api.changeState.mockRejectedValue(
      await failure(502, 'HueCommandError', 'communication issues'),
    );
    await userEvent.click(await power());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'communication issues',
    );
    expect(await power()).toBeChecked();
  });

  it('disables the controls for users who may only look', async () => {
    const { api } = await render({ allowed: false });
    expect(await screen.findByText(/but not control it/)).toBeInTheDocument();
    expect(await power()).toBeDisabled();
    expect(slider(/Brightness/)).toBeDisabled();
    expect(slider(/temperature/)).toBeDisabled();
    expect(color()).toBeDisabled();
    expect(api.changeState).not.toHaveBeenCalled();
  });

  it('disables the controls of a light without power', async () => {
    await render({ state: { reachable: false } });
    expect(await screen.findByText('Not reachable')).toBeInTheDocument();
    expect(await power()).toBeDisabled();
    expect(color()).toBeDisabled();
  });

  it('says when the bridge is offline, and recovers', async () => {
    const { backend, signal } = await render({
      loadError: await failure(503, 'ServiceUnavailableError', 'offline'),
    });
    expect(
      await screen.findByText('The Hue bridge is offline'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    backend.loadError = undefined;
    await signal({ type: 'connection', bridge: 'home', connected: true });
    expect(await power()).toBeChecked();
  });

  it.each([
    [403, 'NotAllowedError', 'You are not allowed to see this'],
    [404, 'NotFoundError', 'Not found on the Hue bridge'],
    [500, 'Error', 'Could not get the state'],
  ])('explains a %s', async (status, name, title) => {
    await render({ loadError: await failure(status, name, 'x') });
    expect(await screen.findByText(title)).toBeInTheDocument();
  });

  it('follows changes made elsewhere, to this light only', async () => {
    const { api, backend, signal, unmount, unsubscribe } = await render();
    await power();
    backend.resource = {
      ...backend.resource,
      state: { on: false, brightness: 60, reachable: true },
    };
    api.getResource.mockClear();
    await signal({ type: 'state', bridge: 'home', resourceIds: ['other'] });
    await signal({ type: 'state', bridge: 'work', resourceIds: ['lamp'] });
    expect(api.getResource).not.toHaveBeenCalled();
    await signal({
      type: 'state',
      bridge: 'home',
      resourceIds: ['other', 'lamp'],
    });
    await waitFor(async () => expect(await power()).not.toBeChecked());
    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('catches up on what changed before signals were connected', async () => {
    jest.useFakeTimers({ advanceTimers: true });
    try {
      const { backend } = await render();
      await power();
      backend.resource = {
        ...backend.resource,
        state: { on: false, brightness: 60, reachable: true },
      };
      await act(async () => {
        await jest.advanceTimersByTimeAsync(2_000);
      });
      expect(await power()).not.toBeChecked();
    } finally {
      jest.useRealTimers();
    }
  });

  it('renders nothing for other entities', async () => {
    await render({ entity: entity('hue-accessory') });
    expect(screen.queryByText('Controls')).not.toBeInTheDocument();
  });
});
