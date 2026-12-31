import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  PlanLayerInput,
  PlanLayerItem,
} from '@beverts312/backstage-plugin-places-react';
import {
  DeviceCapability,
  Measure,
  SensorReadings,
  SmartHomeEvent,
} from '@beverts312/backstage-plugin-smart-home-common';
import { smartHomeApiRef } from '@beverts312/backstage-plugin-smart-home-react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { layers } from './layers';

const HOUR = 60 * 60_000;
const before = (ms: number) => new Date(Date.now() - ms).toISOString();
const warm = (value: number, age = 0): SensorReadings => ({
  temperature: { value, observedAt: before(age) },
});
const sensor = (name: string): PlanLayerItem => ({
  ref: `device:default/${name}`,
  title: name,
  type: 'sensor',
});
const desk = { ref: 'resource:default/desk', title: 'Desk' };

function render(
  measure: Measure,
  input: PlanLayerInput,
  readings: Record<string, SensorReadings>,
) {
  const backend = { readings, error: undefined as Error | undefined };
  const getDevices = jest.fn(async (refs: string[], _options?: object) => {
    if (backend.error) {
      throw backend.error;
    }
    return refs.map(entityRef => {
      const known = backend.readings[entityRef.split('/')[1]];
      return known
        ? {
            entityRef,
            staleAfterMs: 2 * HOUR,
            state: { reachable: true, sensor: known },
          }
        : {
            entityRef,
            problem: { reason: 'unknown-device' as const, message: 'No' },
          };
    });
  });
  let emit: (event: SmartHomeEvent) => void = () => {};
  const signals = {
    subscribe: (_: string, onMessage: any) => {
      emit = onMessage;
      return { unsubscribe: () => {} };
    },
  };
  const { result, rerender } = renderHook(
    (props: PlanLayerInput) => layers[measure](props),
    {
      initialProps: input,
      wrapper: ({ children }) => (
        <TestApiProvider
          apis={[
            [smartHomeApiRef, { getDevices } as any],
            [signalApiRef, signals],
            mockApis.config(),
          ]}
        >
          {children}
        </TestApiProvider>
      ),
    },
  );
  return {
    backend,
    getDevices,
    rerender,
    result,
    loaded: () => waitFor(() => expect(result.current.isLoading).toBe(false)),
    signal: (...capabilities: DeviceCapability[]) =>
      act(async () => emit({ type: 'state', capabilities, devices: [] })),
  };
}

const room = (name: string, ...items: PlanLayerItem[]) => ({
  ref: `place:default/${name}`,
  title: name,
  items,
});

describe('sensor layers', () => {
  it('marks rooms and sensors, and leaves out what has no reading', async () => {
    const { getDevices, loaded, result } = render(
      'temperature',
      {
        rooms: [
          room('two', sensor('a'), sensor('b'), desk),
          room('stale', sensor('old')),
          room('motion', sensor('moves')),
          room('broken', sensor('unknown')),
          room('none', desk),
        ],
        items: [sensor('outside')],
      },
      {
        a: warm(20),
        b: warm(23),
        old: warm(20, 72 * HOUR),
        moves: { motion: { detected: true, observedAt: before(0) } },
        outside: warm(5),
      },
    );
    expect(result.current.isLoading).toBe(true);
    await loaded();
    const { rooms, items, scale } = result.current;
    expect(rooms).toEqual({
      'place:default/two': {
        value: '21.5 °C',
        description: '21.5 °C, mean of 2 sensors',
        level: expect.any(Number),
      },
      'place:default/stale': {
        value: 'stale',
        description: 'stale, last 20.0 °C 3 days ago',
        tone: 'neutral',
      },
    });
    expect(items).toEqual({
      'device:default/a': expect.objectContaining({ value: '20.0 °C' }),
      'device:default/b': expect.objectContaining({ value: '23.0 °C' }),
      'device:default/old': expect.objectContaining({ value: 'stale' }),
      'device:default/outside': expect.objectContaining({ value: '5.0 °C' }),
    });
    expect(scale!.colors).toBe('diverging');
    expect(getDevices).toHaveBeenCalledTimes(1);
    const [refs, asked] = getDevices.mock.calls[0];
    expect(refs).not.toContain(desk.ref);
    // Vendors limit how often the rest, such as lights, can be asked for.
    expect(asked).toEqual({ capabilities: ['sensor'] });
  });

  it('says that a sensor is unknown if it cannot be read', async () => {
    const leak = (name: string) => ({ ...sensor(name), measures: ['leak'] });
    const { loaded, result } = render(
      'leak',
      {
        rooms: [
          room('dry', leak('a')),
          room('both', leak('a'), leak('broken')),
          room('broken', leak('broken')),
          room('warm', sensor('b')),
        ],
        items: [],
      },
      { a: { leak: { detected: false, observedAt: before(0) } }, b: warm(20) },
    );
    await loaded();
    const { rooms, items, scale, tones } = result.current;
    expect(
      Object.entries(rooms!).map(([ref, { value, tone }]) => [
        ref.split('/')[1],
        value,
        tone,
      ]),
    ).toEqual([
      ['dry', 'dry', 'success'],
      ['both', 'unknown', 'neutral'],
      ['broken', 'unknown', 'neutral'],
    ]);
    expect(items!['device:default/broken'].value).toBe('unknown');
    expect(scale).toBeUndefined();
    expect(tones).toHaveProperty('danger');
  });

  it('makes one request for 50 rooms with 100 sensors', async () => {
    const names = Array.from({ length: 100 }, (_, i) => `s${i}`);
    const { getDevices, loaded, result } = render(
      'temperature',
      {
        rooms: Array.from({ length: 50 }, (_, i) =>
          room(`r${i}`, sensor(names[2 * i]), sensor(names[2 * i + 1])),
        ),
        items: [],
      },
      Object.fromEntries(names.map(name => [name, warm(20)])),
    );
    await loaded();
    expect(Object.keys(result.current.rooms!)).toHaveLength(50);
    expect(getDevices).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing without devices', async () => {
    const { getDevices, loaded, result } = render(
      'motion',
      { rooms: [room('none', desk)], items: [] },
      {},
    );
    await loaded();
    expect(getDevices).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ rooms: {}, items: {} });
    expect(result.current.scale).toBeUndefined();
  });

  it('follows signals, with one request at a time', async () => {
    const { backend, getDevices, loaded, result, signal } = render(
      'temperature',
      { rooms: [room('one', sensor('a'))], items: [] },
      { a: warm(20) },
    );
    await loaded();
    const value = () => result.current.rooms!['place:default/one'].value;
    backend.readings = { a: warm(25) };
    await signal('light');
    expect(value()).toBe('20.0 °C');
    await signal('sensor');
    expect(value()).toBe('25.0 °C');
    getDevices.mockClear();

    let answer = () => {};
    getDevices.mockImplementationOnce(async () => {
      await new Promise<void>(resolve => {
        answer = resolve;
      });
      return [];
    });
    await signal('sensor');
    await signal('sensor');
    await signal('sensor');
    expect(getDevices).toHaveBeenCalledTimes(1);
    await act(async () => answer());
    expect(getDevices).toHaveBeenCalledTimes(2);
    expect(value()).toBe('25.0 °C');
  });

  it('keeps readings while the backend is away', async () => {
    const { backend, loaded, result, signal } = render(
      'temperature',
      { rooms: [room('one', sensor('a'))], items: [] },
      { a: warm(20) },
    );
    await loaded();
    backend.error = new Error('offline');
    await signal('sensor');
    expect(result.current.error?.message).toBe('offline');
    expect(result.current.rooms).toHaveProperty(['place:default/one']);
  });

  it('asks again for another floor', async () => {
    const { getDevices, loaded, rerender, result } = render(
      'temperature',
      { rooms: [room('one', sensor('a'))], items: [] },
      { a: warm(20), b: warm(22) },
    );
    await loaded();
    rerender({ rooms: [room('two', sensor('b'))], items: [] });
    await loaded();
    expect(Object.keys(result.current.rooms!)).toEqual(['place:default/two']);
    expect(getDevices).toHaveBeenCalledTimes(2);
  });
});
