import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  GoveeEvent,
  GoveeLightList,
  GoveeLightWithState,
  GoveeStateChange,
} from '@beverts312/backstage-plugin-govee-common';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { goveeApiRef } from '../../api';
import { GoveePage } from './GoveePage';

const light = (name: string, on = true): GoveeLightWithState => ({
  deviceId: name,
  name,
  model: 'H6199',
  capabilities: { brightness: true, color: true },
  state: { on, brightness: 60, reachable: true },
});
const lights = (...items: GoveeLightWithState[]): GoveeLightList => ({
  configured: true,
  items,
});

const failure = (statusCode: number) =>
  ResponseError.fromResponse(
    new Response(JSON.stringify({ error: { name: 'E', message: 'why' } }), {
      status: statusCode,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

async function render(
  options: { list?: GoveeLightList; error?: Error; allowed?: boolean } = {},
) {
  const backend = {
    list: options.list ?? lights(light('Lamp 10'), light('Lamp 2')),
    error: options.error,
  };
  const find = (id: string) =>
    backend.list.items.find(item => item.deviceId === id)!;
  const api = {
    listLights: jest.fn(async () => {
      if (backend.error) {
        throw backend.error;
      }
      return backend.list;
    }),
    getLight: jest.fn(async (id: string) => {
      if (!find(id).state) {
        throw await failure(429);
      }
      return find(id);
    }),
    changeState: jest.fn(async (id: string, change: GoveeStateChange) => ({
      ...find(id),
      state: { ...find(id).state!, on: true, ...change },
    })),
  };
  const listeners = new Set<(event: GoveeEvent) => void>();
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      listeners.add(onMessage);
      return { unsubscribe: () => listeners.delete(onMessage) };
    },
  };
  const entity = {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name: 'govee-light-2',
      annotations: { 'govee.beverts312.io/device-id': 'Lamp 2' },
    },
    spec: { type: 'govee-light' },
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [goveeApiRef, api],
        [signalApiRef, signals],
        [catalogApiRef, catalogApiMock({ entities: [entity] })],
        mockApis.permission({
          authorize:
            options.allowed === false
              ? AuthorizeResult.DENY
              : AuthorizeResult.ALLOW,
        }),
      ]}
    >
      <SWRConfig value={{ provider: () => new Map() }}>
        <GoveePage />
      </SWRConfig>
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
  return {
    api,
    backend,
    signal: (event: GoveeEvent) =>
      act(async () => listeners.forEach(listener => listener(event))),
  };
}

const tile = (name: string) => screen.findByRole('group', { name });
const tiles = () =>
  screen
    .queryAllByRole('group')
    .map(group => group.getAttribute('aria-label'))
    .filter(name => name?.startsWith('Lamp'));
const power = async (name: string) =>
  within(await tile(name)).findByRole('switch', { name: 'On' });

describe('GoveePage', () => {
  it('has controls for each light, by name, and links to entities', async () => {
    const { api } = await render();
    await tile('Lamp 2');
    expect(tiles()).toEqual(['Lamp 2', 'Lamp 10']);
    expect(await screen.findByRole('link', { name: 'Lamp 2' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/govee-light-2',
    );
    expect(screen.queryByRole('link', { name: 'Lamp 10' })).toBeNull();
    // Once on the page, not on each light.
    expect(screen.getAllByText(/can take a minute or more/)).toHaveLength(1);
    await userEvent.click(await power('Lamp 10'));
    await waitFor(() =>
      expect(api.changeState).toHaveBeenCalledWith('Lamp 10', { on: false }),
    );
  });

  it('filters', async () => {
    await render();
    await tile('Lamp 2');
    const filter = screen.getByRole('searchbox', { name: 'Filter by name' });
    await userEvent.type(filter, 'LAMP 1');
    expect(tiles()).toEqual(['Lamp 10']);
    await userEvent.type(filter, 'x');
    expect(tiles()).toEqual([]);
    expect(
      screen.getByText('No light has that in its name.'),
    ).toBeInTheDocument();
  });

  it('follows a change without getting the list again', async () => {
    const { api, backend, signal } = await render();
    expect(await power('Lamp 2')).toBeChecked();
    api.listLights.mockClear();
    api.getLight.mockClear();
    backend.list = lights(light('Lamp 10'), light('Lamp 2', false));
    await signal({ type: 'state', deviceIds: ['Lamp 2'] });
    await waitFor(async () => expect(await power('Lamp 2')).not.toBeChecked());
    expect(await power('Lamp 10')).toBeChecked();
    expect(api.getLight).toHaveBeenCalledTimes(1);
    expect(api.listLights).not.toHaveBeenCalled();
  });

  it('shows lights that are added, and keeps them if that fails', async () => {
    const { backend, signal } = await render();
    await tile('Lamp 2');
    backend.list = lights(...backend.list.items, light('Lamp 3'));
    await signal({ type: 'lights' });
    expect(await tile('Lamp 3')).toBeInTheDocument();
    backend.error = await failure(503);
    await signal({ type: 'lights' });
    expect(
      await screen.findByText('Govee is not available'),
    ).toBeInTheDocument();
    expect(tiles()).toEqual(['Lamp 2', 'Lamp 3', 'Lamp 10']);
  });

  it('says why a light has no state', async () => {
    const { state, ...unknown } = light('Lamp 2');
    await render({ list: lights(light('Lamp 1'), unknown) });
    expect(
      await within(await tile('Lamp 2')).findByText('Too many requests'),
    ).toBeInTheDocument();
    expect(await power('Lamp 1')).toBeChecked();
  });

  it('is disabled for users who may only look, and says so once', async () => {
    await render({ allowed: false });
    expect(
      await screen.findByText(/You can see the lights, but not control them/),
    ).toBeInTheDocument();
    expect(await power('Lamp 2')).toBeDisabled();
    expect(screen.queryByText(/You can see this/)).toBeNull();
  });

  it.each([
    [403, 'You are not allowed to see this'],
    [429, 'Too many requests'],
    [503, 'Govee is not available'],
  ])('explains a %s', async (status, title) => {
    await render({ error: await failure(status) });
    expect(await screen.findByText(title)).toBeInTheDocument();
  });

  it.each([
    [{ configured: false, items: [] }, /No Govee account is set up/],
    [lights(), /There are no lights in the Govee account/],
  ])('says why there are no lights', async (list, text) => {
    await render({ list });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});
