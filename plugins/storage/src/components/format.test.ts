import { baseName, formatSize } from './format';

it.each([
  [0, '0 B'],
  [999, '999 B'],
  [1000, '1.0 kB'],
  [999_999, '1.0 MB'],
  [15_400_000, '15 MB'],
  [2.5e12, '2.5 TB'],
])('formats %d bytes', (bytes, text) => {
  expect(formatSize(bytes)).toBe(text);
});

it('takes the last part of a name', () => {
  expect(['a', 'a/b', 'a/b/'].map(baseName)).toEqual(['a', 'b', 'b']);
});
