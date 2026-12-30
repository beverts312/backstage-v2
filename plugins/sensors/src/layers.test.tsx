import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  PlanLayerInput,
  PlanLayerItem,
} from '@beverts312/backstage-plugin-places-react';
import {
  SensorReadings,
  SensorsEvent,
} from '@beverts312/backstage-plugin-sensors-common';
import { act, renderHook, waitFor } from '@testing-library/react';
import { sensorsApiRef } from './api';
import { PlanMeasure } from './labels';
import { layers } from './layers';

const HOUR = 60 * 60_000;
const before = (ms: number) => new Date(Date.now() - ms).toISOString();
const warm = (value: number, age = 0): SensorReadings => ({
  temperature: { value, observedAt: before(age) },
});
const sensor = (name: string): PlanLayerItem => ({
  ref: `resource:default/${name}`,
  title: name,
  type: 'sensor',
  annotations: { 'sensors.beverts312.io/id': `fake/${name}` },
});
const desk = { ref: 'resource:default/desk', title: 'Desk' };

function render(
  measure: PlanMeasure,
  input: PlanLayerInput,
  readings: Record<string, SensorReadings>,
) {
  const backend = { readings, error: undefined as Error | undefined };
  const getSensors = jest.fn(async (refs: string[]) => {
    if (backend.error) {
      throw backend.error;
    }
    return {
      staleAfterMs: 2 * HOUR,
      items: refs.map(entityRef => {
        const known = backend.readings[entityRef.split('/')[1]];
        return known
          ? { entityRef, state: { reachable: true, readings: known } }
          : {
              entityRef,
              problem: { reason: 'unknown-sensor' as const, message: 'No' },
            };
      }),
    };
  });
  let emit: (event: SensorsEvent) => void = () => {};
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
            [sensorsApiRef, { getSensors, getSensor: jest.fn() }],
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
    getSensors,
    rerender,
    result,
    loaded: () => waitFor(() => expect(result.current.isLoading).toBe(false)),
    signal: (...sensorIds: string[]) =>
      act(async () => emit({ type: 'state', sensorIds })),
  };
}

const room = (name: string, ...items: PlanLayerItem[]) => ({
  ref: `place:default/${name}`,
  title: name,
  items,
});

describe('sensor layers', () => {
  it('marks rooms and sensors, and leaves out what has no reading', async () => {
    const { getSensors, loaded, result } = render(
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
      'resource:default/a': expect.objectContaining({ value: '20.0 °C' }),
      'resource:default/b': expect.objectContaining({ value: '23.0 °C' }),
      'resource:default/old': expect.objectContaining({ value: 'stale' }),
      'resource:default/outside': expect.objectContaining({ value: '5.0 °C' }),
    });
    expect(scale!.colors).toBe('diverging');
    expect(getSensors).toHaveBeenCalledTimes(1);
    expect(getSensors.mock.calls[0][0]).not.toContain(desk.ref);
  });

  it('makes one request for 50 rooms with 100 sensors', async () => {
    const names = Array.from({ length: 100 }, (_, i) => `s${i}`);
    const { getSensors, loaded, result } = render(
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
    expect(getSensors).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing without sensors', async () => {
    const { getSensors, loaded, result } = render(
      'motion',
      { rooms: [room('none', desk)], items: [] },
      {},
    );
    await loaded();
    expect(getSensors).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ rooms: {}, items: {} });
    expect(result.current.scale).toBeUndefined();
  });

  it('follows signals, with one request at a time', async () => {
    const { backend, getSensors, loaded, result, signal } = render(
      'temperature',
      { rooms: [room('one', sensor('a'))], items: [] },
      { a: warm(20) },
    );
    await loaded();
    const value = () => result.current.rooms!['place:default/one'].value;
    backend.readings = { a: warm(25) };
    await signal('fake/other');
    expect(value()).toBe('20.0 °C');
    await signal('fake/a');
    expect(value()).toBe('25.0 °C');
    getSensors.mockClear();

    let answer = () => {};
    getSensors.mockImplementationOnce(async () => {
      await new Promise<void>(resolve => {
        answer = resolve;
      });
      return { staleAfterMs: HOUR, items: [] };
    });
    await signal('fake/a');
    await signal('fake/a');
    await signal('fake/a');
    expect(getSensors).toHaveBeenCalledTimes(1);
    await act(async () => answer());
    expect(getSensors).toHaveBeenCalledTimes(2);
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
    await signal('fake/a');
    expect(result.current.error?.message).toBe('offline');
    expect(result.current.rooms).toHaveProperty(['place:default/one']);
  });

  it('asks again for another floor', async () => {
    const { getSensors, loaded, rerender, result } = render(
      'temperature',
      { rooms: [room('one', sensor('a'))], items: [] },
      { a: warm(20), b: warm(22) },
    );
    await loaded();
    rerender({ rooms: [room('two', sensor('b'))], items: [] });
    await loaded();
    expect(Object.keys(result.current.rooms!)).toEqual(['place:default/two']);
    expect(getSensors).toHaveBeenCalledTimes(2);
  });
});
