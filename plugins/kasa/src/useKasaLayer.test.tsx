import { TestApiProvider } from '@backstage/frontend-test-utils';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  KasaDevice,
  KasaEvent,
} from '@beverts312/backstage-plugin-kasa-common';
import { PlanLayerInput } from '@beverts312/backstage-plugin-places-react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { kasaApiRef } from './api';
import { useKasaLayer } from './useKasaLayer';

const refOf = (name: string) => `resource:default/${name}`;
const device = (name: string, more: Partial<KasaDevice> = {}): KasaDevice => ({
  entityRef: refOf(name),
  name,
  protected: false,
  reachable: true,
  on: false,
  ...more,
});
const outlets = (...states: boolean[]) =>
  states.map((on, i) => ({
    outlet: i + 1,
    name: `Outlet ${i + 1}`,
    on,
    protected: false,
  }));

const DEVICES = [
  device('lamp', { on: true }),
  device('fan'),
  device('dimmer', { on: true, brightness: 60 }),
  device('strip', { on: true, outlets: outlets(true, false, false) }),
  // It was on when it was last seen.
  device('gone', { on: true, reachable: false }),
  device('gone-strip', { reachable: false, outlets: outlets(true, false) }),
];

const item = (name: string) => ({ ref: refOf(name), title: name });
const room = (name: string, ...items: string[]) => ({
  ref: `place:default/${name}`,
  title: name,
  items: items.map(item),
});

async function render(input: PlanLayerInput) {
  const backend = { devices: DEVICES, error: undefined as Error | undefined };
  let emit: (event: KasaEvent) => void = () => {};
  const api = {
    listDevices: jest.fn(async () => {
      if (backend.error) {
        throw backend.error;
      }
      return { items: backend.devices };
    }),
    getDevice: jest.fn(),
    changeState: jest.fn(),
  };
  const signals = {
    subscribe: (_: string, onMessage: any) => {
      emit = onMessage;
      return { unsubscribe: () => {} };
    },
  };
  const { result } = renderHook(() => useKasaLayer(input), {
    wrapper: ({ children }) => (
      <TestApiProvider
        apis={[
          [kasaApiRef, api],
          [signalApiRef, signals],
        ]}
      >
        {children}
      </TestApiProvider>
    ),
  });
  expect(result.current.isLoading).toBe(true);
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  return {
    api,
    backend,
    result,
    signal: () => act(async () => emit({ entityRefs: [refOf('fan')] })),
    markOf: (name: string) => result.current.rooms![`place:default/${name}`],
  };
}

describe('useKasaLayer', () => {
  it.each([
    ['one that is on', ['lamp'], 'on', 'on', 'success'],
    ['one that is off', ['fan'], 'off', 'off', 'neutral'],
    ['a dimmer', ['dimmer'], 'on', 'on, at 60%', 'success'],
    [
      'the outlets of a strip',
      ['strip', 'fan'],
      '1 of 4 on',
      '1 of 4 Kasa devices on',
      'success',
    ],
    [
      'what is listed twice',
      ['lamp', 'lamp', 'fan'],
      '1 of 2 on',
      '1 of 2 Kasa devices on',
      'success',
    ],
    ['one that is offline', ['gone'], 'offline', 'offline', 'warning'],
    [
      'an offline strip',
      ['gone-strip'],
      'offline',
      'all 2 Kasa devices offline',
      'warning',
    ],
    [
      'some that are offline',
      ['fan', 'gone'],
      '0 of 2 on',
      '0 of 2 Kasa devices on, 1 offline',
      'warning',
    ],
  ])('describes a room with %s', async (_, names, value, description, tone) => {
    const { markOf } = await render({
      rooms: [room('x', 'desk', ...names)],
      items: [],
    });
    expect(markOf('x')).toEqual({ value, description, tone });
  });

  it('marks devices, and leaves out what has none', async () => {
    const { api, result } = await render({
      rooms: [
        room('office', 'desk', 'strip'),
        room('bath', 'desk'),
        { ref: 'place:default/empty', title: 'empty' },
      ],
      items: [item('lamp')],
    });
    expect(Object.keys(result.current.rooms!)).toEqual([
      'place:default/office',
    ]);
    expect(result.current.items).toEqual({
      [refOf('strip')]: {
        value: '1 of 3 on',
        description: '1 of 3 outlets on',
        tone: 'success',
      },
      [refOf('lamp')]: { value: 'on', description: 'on', tone: 'success' },
    });
    expect(api.listDevices).toHaveBeenCalledTimes(1);
  });

  it('follows changes, and keeps the last state if that fails', async () => {
    const { backend, markOf, result, signal } = await render({
      rooms: [room('hall', 'fan')],
      items: [],
    });
    expect(markOf('hall').value).toBe('off');
    backend.devices = [device('fan', { on: true })];
    await signal();
    expect(markOf('hall').value).toBe('on');
    backend.error = new Error('away');
    await signal();
    expect(result.current.error?.message).toBe('away');
    expect(markOf('hall').value).toBe('on');
  });
});
