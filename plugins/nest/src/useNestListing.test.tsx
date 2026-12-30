import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { nestApiRef } from './api';
import { useNestListing } from './useNestListing';

function render(list: object) {
  const api = { listThermostats: jest.fn(async () => list) };
  let send: (event: object) => void = () => {};
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      send = onMessage;
      return { unsubscribe: () => {} };
    },
  };
  const { result } = renderHook(() => useNestListing(), {
    wrapper: ({ children }) => (
      <TestApiProvider
        apis={
          [
            [nestApiRef, api],
            [signalApiRef, signals],
            [catalogApiRef, catalogApiMock({ entities: [] })],
            mockApis.permission({ authorize: AuthorizeResult.DENY }),
          ] as any
        }
      >
        <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
      </TestApiProvider>
    ),
  });
  return {
    api,
    result,
    signal: (event: object) => act(async () => send(event)),
  };
}

const thermostat = (name: string, state?: object) => ({
  type: 'thermostat',
  deviceId: name,
  name,
  room: 'Hallway',
  state,
});

it('has the thermostats, and follows their states', async () => {
  const { api, result, signal } = render({
    configured: true,
    items: [
      thermostat('A', { reachable: true, mode: 'heat', hvac: 'off' }),
      thermostat('B', { reachable: true, mode: 'off' }),
      thermostat('C', { reachable: false, mode: 'heat' }),
      thermostat('D'),
    ],
  });
  const states = () => result.current.devices?.map(({ state }) => state);
  await waitFor(() =>
    expect(states()).toEqual(['on', 'off', 'offline', undefined]),
  );
  expect(result.current.devices![0]).toMatchObject({
    type: 'thermostat',
    room: 'Hallway',
  });
  api.listThermostats.mockResolvedValue({
    configured: true,
    items: [thermostat('A', { reachable: true, mode: 'off' })],
  });
  await signal({ type: 'state', deviceIds: ['A'] });
  await waitFor(() => expect(states()).toEqual(['off']));
});

it('says that there is no account', async () => {
  const { result } = render({ configured: false, items: [] });
  await waitFor(() => expect(result.current.notice).toBeDefined());
});
