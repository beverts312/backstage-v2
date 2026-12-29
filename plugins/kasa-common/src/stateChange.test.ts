import { normalizeKasaStateChange } from './stateChange';

describe('normalizeKasaStateChange', () => {
  it('turns a device on with its brightness', () => {
    expect(normalizeKasaStateChange({ brightness: 40.4 })).toEqual({
      on: true,
      brightness: 40,
    });
    expect(normalizeKasaStateChange({ on: false })).toEqual({ on: false });
  });

  it.each([
    [{}, /Nothing to change/],
    [{ on: 'yes' }, /on must be true or false/],
    [{ brightness: 0 }, /from 1 to 100/],
    [{ brightness: 101 }, /from 1 to 100/],
    [{ brightness: NaN }, /from 1 to 100/],
    [{ on: false, brightness: 20 }, /not both/],
    [{ color: '#ff0000' }, /Unknown Kasa state: color/],
  ])('rejects %j', (change, message) => {
    expect(() => normalizeKasaStateChange(change as any)).toThrow(message);
  });
});
