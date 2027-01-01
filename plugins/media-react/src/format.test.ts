import { formatDuration } from './format';

describe('formatDuration', () => {
  it.each([
    [0.2, '0:01'],
    [59.6, '1:00'],
    [93.5, '1:34'],
    [3725, '1:02:05'],
  ])('formats %d seconds', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});
