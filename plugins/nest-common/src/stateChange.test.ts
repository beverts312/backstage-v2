import { normalizeNestStateChange } from './stateChange';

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
