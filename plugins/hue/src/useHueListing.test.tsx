import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { hueApiRef } from './api';
import { useHueListing } from './useHueListing';

const ENTITY = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'hue-light-1',
    annotations: {
      'hue.beverts312.io/bridge': 'home',
      'hue.beverts312.io/resource-id': 'Lamp',
    },
  },
};

function render(list: object) {
  const api = { listResources: jest.fn(async () => list) };
  let send: (event: object) => void = () => {};
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      send = onMessage;
      return { unsubscribe: () => {} };
    },
  };
  const { result } = renderHook(() => useHueListing(), {
    wrapper: ({ children }) => (
      <TestApiProvider
        apis={
          [
            [hueApiRef, api],
            [signalApiRef, signals],
            [catalogApiRef, catalogApiMock({ entities: [ENTITY] })],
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

const item = (type: string, name: string, more: object = {}) => ({
  bridge: 'home',
  resourceId: name,
  type,
  name,
  state: { on: true, reachable: true },
  ...more,
});
const ITEMS = [
  item('bridge', 'Bridge'),
  item('accessory', 'Button'),
  item('room', 'Office', { lights: ['Lamp'] }),
  item('room', 'Attic', { lights: [] }),
  item('zone', 'Downstairs', { lights: ['Lamp', 'Coffee'] }),
  item('light', 'Lamp'),
  item('light', 'Coffee', {
    product: { name: 'Hue smart plug' },
    state: { on: false, reachable: true },
  }),
];
const HOME = {
  bridges: [{ name: 'home', connection: 'connected' }],
  items: ITEMS,
};

it('has lights with their rooms, and rooms and zones with lights', async () => {
  const { result } = render(HOME);
  await waitFor(() =>
    expect(result.current.devices?.[2].entityRef).toBe(
      'resource:default/hue-light-1',
    ),
  );
  const { devices, notice, isReadOnly } = result.current;
  expect(
    devices!.map(({ name, type, room, state }) => [name, type, room, state]),
  ).toEqual([
    ['All of Office', 'light-group', 'Office', 'on'],
    ['Downstairs', 'light-group', undefined, 'on'],
    ['Lamp', 'light', 'Office', 'on'],
    ['Coffee', 'plug', undefined, 'off'],
  ]);
  expect(notice).toBeUndefined();
  await waitFor(() => expect(isReadOnly).toBe(true));
});

it('tells the rooms of several bridges apart, and says what is offline', async () => {
  const { result } = render({
    bridges: [...HOME.bridges, { name: 'cabin', connection: 'offline' }],
    items: ITEMS,
  });
  await waitFor(() => expect(result.current.devices).toBeDefined());
  expect(result.current.devices![2].room).toBe('Office (home)');
  expect(result.current.notice).toBeDefined();
});

it('gets the states again when one changes', async () => {
  const { api, result, signal } = render(HOME);
  await waitFor(() => expect(result.current.devices).toBeDefined());
  api.listResources.mockResolvedValue({
    ...HOME,
    items: [item('light', 'Lamp', { state: { on: true, reachable: false } })],
  });
  await signal({ type: 'state', bridge: 'home', resourceIds: ['Lamp'] });
  await waitFor(() =>
    expect(result.current.devices?.map(({ state }) => state)).toEqual([
      'offline',
    ]),
  );
});
