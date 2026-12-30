import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { goveeApiRef } from './api';
import { useGoveeListing } from './useGoveeListing';

function render(list: object) {
  const api = { listLights: jest.fn(async () => list) };
  let send: (event: object) => void = () => {};
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      send = onMessage;
      return { unsubscribe: () => {} };
    },
  };
  const { result } = renderHook(() => useGoveeListing(), {
    wrapper: ({ children }) => (
      <TestApiProvider
        apis={
          [
            [goveeApiRef, api],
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

const light = (name: string, state?: object) => ({
  deviceId: name,
  name,
  state,
});

it('has the lights, and follows their states', async () => {
  const { api, result, signal } = render({
    configured: true,
    items: [light('Strip', { on: true, reachable: true }), light('New')],
  });
  const states = () =>
    result.current.devices?.map(({ name, type, state }) => [name, type, state]);
  await waitFor(() =>
    expect(states()).toEqual([
      ['Strip', 'light', 'on'],
      ['New', 'light', undefined],
    ]),
  );
  expect(result.current.notice).toBeUndefined();
  api.listLights.mockResolvedValue({
    configured: true,
    items: [light('Strip', { on: false, reachable: true })],
  });
  await signal({ type: 'state', deviceIds: ['Strip'] });
  await waitFor(() => expect(states()).toEqual([['Strip', 'light', 'off']]));
});

it('says that there is no account', async () => {
  const { result } = render({ configured: false, items: [] });
  await waitFor(() => expect(result.current.notice).toBeDefined());
});
