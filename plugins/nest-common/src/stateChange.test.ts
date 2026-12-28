import { NestStateChange } from './types';
import {
  applyNestStateChange,
  mergeNestStateChanges,
  normalizeNestStateChange,
} from './stateChange';

describe('normalizeNestStateChange', () => {
  it('leaves out what is undefined', () => {
    expect(
      Object.keys(normalizeNestStateChange({ mode: undefined, eco: false })),
    ).toEqual(['eco']);
    expect(
      normalizeNestStateChange({
        mode: 'heat-cool',
        heatCelsius: 18,
        coolCelsius: 24,
      }),
    ).toEqual({ mode: 'heat-cool', heatCelsius: 18, coolCelsius: 24 });
  });

  it.each([
    [{}, /Nothing to change/],
    [{ fan: true }, /Unknown thermostat state: fan/],
    [{ mode: 'HEAT' }, /mode must be one of/],
    [{ eco: 'off' }, /eco must be/],
    [{ heatCelsius: NaN }, /heatCelsius must be a number/],
    [{ coolCelsius: '20' }, /coolCelsius must be a number/],
    [{ heatCelsius: 20, coolCelsius: 20 }, /must be higher/],
  ])('rejects %j', (change, message) => {
    expect(() => normalizeNestStateChange(change as any)).toThrow(message);
  });
});

describe('mergeNestStateChanges', () => {
  it.each<[NestStateChange, NestStateChange, NestStateChange]>([
    [{ heatCelsius: 19 }, { heatCelsius: 20 }, { heatCelsius: 20 }],
    [
      { heatCelsius: 19 },
      { coolCelsius: 25 },
      { heatCelsius: 19, coolCelsius: 25 },
    ],
    [{ mode: 'heat' }, { heatCelsius: 20 }, { mode: 'heat', heatCelsius: 20 }],
    // A temperature for before has no meaning after these.
    [{ heatCelsius: 20 }, { mode: 'cool' }, { mode: 'cool' }],
    [{ eco: false, heatCelsius: 20 }, { eco: true }, { eco: true }],
  ])('merges %j and %j', (first, second, merged) => {
    expect(mergeNestStateChanges(first, second)).toEqual(merged);
  });
});

describe('applyNestStateChange', () => {
  const state = {
    reachable: true,
    mode: 'heat' as const,
    eco: false,
    heatCelsius: 20,
  };

  it('sets a temperature, and keeps the rest', () => {
    expect(
      applyNestStateChange(state, { mode: 'heat', heatCelsius: 21 }),
    ).toEqual({ ...state, heatCelsius: 21 });
  });

  it.each([{ mode: 'cool' as const }, { eco: true }])(
    'does not know the temperatures after %j',
    change => {
      expect(applyNestStateChange(state, change)).toEqual({
        reachable: true,
        mode: 'heat',
        eco: false,
        ...change,
      });
    },
  );
});
