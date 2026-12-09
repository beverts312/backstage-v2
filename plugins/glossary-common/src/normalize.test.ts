import { normalizeTermName } from './normalize';

describe('normalizeTermName', () => {
  it.each([
    ['API', 'api'],
    ['  Service   Level  Objective ', 'service level objective'],
    ['Single Sign-On', 'single sign on'],
    ['single_sign/on', 'single sign on'],
    ['U.S.A.', 'usa'],
    ["Bob's term", 'bobs term'],
    ['Bob’s term', 'bobs term'],
    ['(SLO)', 'slo'],
    ['ＡＰＩ', 'api'],
    ['Straße', 'straße'],
    ['Café', 'café'],
    ['हिन्दी', 'हिन्दी'],
  ])('normalises %j to %j', (input, expected) => {
    expect(normalizeTermName(input)).toBe(expected);
  });

  it('keeps symbols that distinguish names', () => {
    expect(normalizeTermName('C++')).toBe('c++');
    expect(normalizeTermName('C#')).toBe('c#');
    expect(normalizeTermName('R&D')).toBe('r&d');
    expect(new Set(['C', 'C++', 'C#'].map(normalizeTermName)).size).toBe(3);
  });

  it('returns an empty string when nothing is left', () => {
    expect(normalizeTermName(' ... -- ')).toBe('');
  });

  it('is idempotent', () => {
    for (const value of ['Single Sign-On', 'U.S.A.', 'C++', 'ＡＰＩ']) {
      const once = normalizeTermName(value);
      expect(normalizeTermName(once)).toBe(once);
    }
  });
});
