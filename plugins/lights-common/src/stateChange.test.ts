import {
  applyLightStateChange,
  mergeLightStateChanges,
  normalizeLightStateChange,
} from './stateChange';

describe('normalizeLightStateChange', () => {
  it('turns the light on when something else is set', () => {
    expect(normalizeLightStateChange({ brightness: 40 })).toEqual({
      on: true,
      brightness: 40,
    });
    expect(normalizeLightStateChange({ color: '#FF8800' })).toEqual({
      on: true,
      color: '#ff8800',
    });
  });

  it('ignores the rest when turning off', () => {
    expect(
      normalizeLightStateChange({
        on: false,
        brightness: 40,
        color: '#ff0000',
      }),
    ).toEqual({ on: false });
  });

  it.each([
    [{}, /Nothing to change/],
    [{ on: undefined }, /Nothing to change/],
    [{ on: 'yes' }, /true or false/],
    [{ brightness: 0 }, /1 to 100/],
    [{ brightness: 101 }, /1 to 100/],
    [{ brightness: NaN }, /1 to 100/],
    [{ brightness: '50' }, /1 to 100/],
    [{ color: 'red' }, /#rrggbb/],
    [{ color: '#fff' }, /#rrggbb/],
    [{ color: '#000000' }, /black/],
    [{ temperature: 200 }, /kelvin/],
    [{ color: '#ff0000', temperature: 2700 }, /not both/],
    [{ dim: 5 }, /Unknown light state: dim/],
  ])('rejects %j', (change, message) => {
    expect(() => normalizeLightStateChange(change as any)).toThrow(message);
  });
});

describe('mergeLightStateChanges', () => {
  it.each([
    [{ brightness: 1 }, { brightness: 2 }, { brightness: 2 }],
    [
      { brightness: 1 },
      { color: '#ff0000' },
      { brightness: 1, color: '#ff0000' },
    ],
    [{ color: '#ff0000' }, { temperature: 2700 }, { temperature: 2700 }],
    [{ temperature: 2700 }, { color: '#ff0000' }, { color: '#ff0000' }],
    [{ brightness: 1 }, { on: false }, { on: false }],
    [{ on: false }, { brightness: 1 }, { on: true, brightness: 1 }],
    [{ on: false }, { on: true }, { on: true }],
  ])('merges %j and %j', (first, second, merged) => {
    expect(mergeLightStateChanges(first, second)).toEqual(merged);
  });
});

describe('applyLightStateChange', () => {
  const state = { on: false, brightness: 5, color: '#ff0000', reachable: true };
  it('turns the light on for any other change', () => {
    expect(applyLightStateChange(state, { temperature: 2700 })).toEqual({
      on: true,
      brightness: 5,
      temperature: 2700,
      reachable: true,
    });
  });
  it('remembers the rest when turned off', () => {
    expect(
      applyLightStateChange({ ...state, on: true }, { on: false }),
    ).toEqual(state);
  });
});
