import { toEntityName, withoutDuplicates } from './entityName';

describe('toEntityName', () => {
  it.each([
    ['Living Room TV', 'living-room-tv'],
    ["Jane's iPhone (2)", 'janes-iphone-2'],
    ['  Café – Küche ', 'cafe-kuche'],
    ['電話', 'client-00005e005301'],
    ['', 'client-00005e005301'],
    ['a'.repeat(80), 'a'.repeat(63)],
    [`${'a'.repeat(62)} b`, 'a'.repeat(62)],
  ])('%j: %s', (name, expected) => {
    expect(toEntityName(name, '00:00:5e:00:53:01')).toBe(expected);
  });
});

describe('withoutDuplicates', () => {
  it('numbers names that are used again', () => {
    expect(withoutDuplicates(['tv', 'tv-2', 'tv', 'tv'])).toEqual([
      'tv',
      'tv-2',
      'tv-3',
      'tv-4',
    ]);
    const long = 'a'.repeat(63);
    expect(withoutDuplicates([long, long])[1]).toBe(`${'a'.repeat(61)}-2`);
  });
});
