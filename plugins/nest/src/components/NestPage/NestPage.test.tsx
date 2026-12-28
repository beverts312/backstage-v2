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
  applyNestStateChange,
  NestEvent,
  NestStateChange,
  NestThermostatList,
  NestThermostatWithState,
} from '@beverts312/backstage-plugin-nest-common';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { nestApiRef } from '../../api';
import { NestPage } from './NestPage';

const thermostat = (
  name: string,
  room?: string,
  heatCelsius = 20,
): NestThermostatWithState => ({
  type: 'thermostat',
  deviceId: name,
  name,
  ...(room && { room }),
  scale: 'celsius',
  modes: ['heat', 'off'],
  eco: true,
  limits: { minCelsius: 10, maxCelsius: 30 },
  state: { reachable: true, mode: 'heat', eco: false, heatCelsius },
});
const thermostats = (
  ...items: NestThermostatWithState[]
): NestThermostatList => ({ configured: true, items });

const failure = (status: number) =>
  ResponseError.fromResponse(
    new Response(JSON.stringify({ error: { name: 'E', message: 'why' } }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

async function render(
  options: { list?: NestThermostatList; error?: Error; allowed?: boolean } = {},
) {
  const backend = {
    list:
      options.list ??
      thermostats(thermostat('Zone 10', 'Attic'), thermostat('Zone 2', 'Hall')),
    error: options.error,
  };
  const find = (id: string) =>
    backend.list.items.find(item => item.deviceId === id)!;
  const api = {
    listThermostats: jest.fn(async () => {
      if (backend.error) {
        throw backend.error;
      }
      return backend.list;
    }),
    getThermostat: jest.fn(async (id: string) => find(id)),
    changeState: jest.fn(async (id: string, change: NestStateChange) => ({
      ...find(id),
      state: applyNestStateChange(find(id).state, change),
    })),
  };
  const listeners = new Set<(event: NestEvent) => void>();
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
      name: 'nest-thermostat-2',
      annotations: { 'nest.beverts312.io/device-id': 'Zone 2' },
    },
    spec: { type: 'nest-thermostat' },
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [nestApiRef, api],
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
        <NestPage />
      </SWRConfig>
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
  return {
    api,
    backend,
    signal: (event: NestEvent) =>
      act(async () => listeners.forEach(listener => listener(event))),
  };
}

const tile = (name: string) => screen.findByRole('group', { name });
const tiles = () =>
  screen
    .queryAllByRole('group')
    .map(group => group.getAttribute('aria-label'))
    .filter(name => name?.startsWith('Zone'));
const higher = async (name: string) =>
  within(await tile(name)).getByRole('button', { name: 'Heat to: higher' });

describe('NestPage', () => {
  it('has each thermostat, by name, with its room, controls and entity', async () => {
    const { api } = await render();
    expect(within(await tile('Zone 2')).getByText('Hall')).toBeInTheDocument();
    expect(tiles()).toEqual(['Zone 2', 'Zone 10']);
    expect(await screen.findByRole('link', { name: 'Zone 2' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/nest-thermostat-2',
    );
    expect(screen.queryByRole('link', { name: 'Zone 10' })).toBeNull();
    await waitFor(async () => expect(await higher('Zone 10')).toBeEnabled());
    await userEvent.click(await higher('Zone 10'));
    await waitFor(
      () =>
        expect(api.changeState.mock.calls).toEqual([
          ['Zone 10', { heatCelsius: 20.5 }],
        ]),
      { timeout: 3_000 },
    );
    expect(within(await tile('Zone 2')).getByText('20 °C')).toBeInTheDocument();
  });

  it('filters by name and room', async () => {
    await render();
    await tile('Zone 2');
    const filter = screen.getByRole('searchbox');
    await userEvent.type(filter, 'ZONE 1');
    expect(tiles()).toEqual(['Zone 10']);
    await userEvent.clear(filter);
    await userEvent.type(filter, 'hall');
    expect(tiles()).toEqual(['Zone 2']);
    await userEvent.type(filter, 'x');
    expect(tiles()).toEqual([]);
    expect(
      screen.getByText('No thermostat has that in its name or room.'),
    ).toBeInTheDocument();
  });

  it('follows a change without getting the list again', async () => {
    const { api, backend, signal } = await render();
    await tile('Zone 2');
    api.listThermostats.mockClear();
    api.getThermostat.mockClear();
    backend.list = thermostats(
      thermostat('Zone 10'),
      thermostat('Zone 2', 'Hall', 23),
    );
    await signal({ type: 'state', deviceIds: ['Zone 2'] });
    expect(
      await within(await tile('Zone 2')).findByText('23 °C'),
    ).toBeInTheDocument();
    expect(api.getThermostat).toHaveBeenCalledTimes(1);
    expect(api.listThermostats).not.toHaveBeenCalled();
  });

  it('shows thermostats that are added, and keeps them if that fails', async () => {
    const { backend, signal } = await render();
    await tile('Zone 2');
    backend.list = thermostats(...backend.list.items, thermostat('Zone 3'));
    await signal({ type: 'devices' });
    expect(await tile('Zone 3')).toBeInTheDocument();
    backend.error = await failure(503);
    await signal({ type: 'devices' });
    expect(await screen.findByText('Nest is not available')).toBeVisible();
    expect(tiles()).toEqual(['Zone 2', 'Zone 3', 'Zone 10']);
  });

  it('is disabled for users who may only look, and says so once', async () => {
    await render({ allowed: false });
    expect(
      await screen.findByText(/see the thermostats, but not control them/),
    ).toBeInTheDocument();
    expect(await higher('Zone 2')).toBeDisabled();
    expect(screen.queryByText(/You can see this/)).toBeNull();
  });

  it.each([
    [403, 'You are not allowed to see this'],
    [429, 'Too many requests'],
    [503, 'Nest is not available'],
  ])('explains a %s', async (status, title) => {
    await render({ error: await failure(status) });
    expect(await screen.findByText(title)).toBeInTheDocument();
  });

  it.each([
    [{ configured: false, items: [] }, /No Nest account is set up/],
    [thermostats(), /There are no thermostats in the Nest account/],
  ])('says why there are no thermostats', async (list, text) => {
    await render({ list });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});
