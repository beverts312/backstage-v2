import { ago } from './ago';

const NOW = Date.parse('2026-01-10T12:00:00Z');

describe('ago', () => {
  it.each([
    ['2026-01-10T12:05:00Z', 'just now'],
    ['2026-01-10T11:59:01Z', 'just now'],
    ['2026-01-10T11:59:00Z', '1 minute ago'],
    ['2026-01-10T11:00:01Z', '59 minutes ago'],
    ['2026-01-10T10:01:00Z', '1 hour ago'],
    ['2026-01-07T12:00:00Z', '3 days ago'],
    ['yesterday', 'at an unknown time'],
  ])('%s was %s', (time, expected) => {
    expect(ago(time, NOW, 'en')).toBe(expected);
  });
});
