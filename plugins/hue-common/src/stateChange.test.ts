import { normalizeHueStateChange } from './stateChange';

describe('normalizeHueStateChange', () => {
  it('turns the light on when something else is set', () => {
    expect(normalizeHueStateChange({ brightness: 40 })).toEqual({
      on: true,
      brightness: 40,
    });
    expect(normalizeHueStateChange({ color: '#FF8800' })).toEqual({
      on: true,
      color: '#ff8800',
    });
  });

  it('ignores the rest when turning off', () => {
    expect(
      normalizeHueStateChange({ on: false, brightness: 40, color: '#ff0000' }),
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
    [{ dim: 5 }, /Unknown Hue state: dim/],
  ])('rejects %j', (change, message) => {
    expect(() => normalizeHueStateChange(change as any)).toThrow(message);
  });
});
