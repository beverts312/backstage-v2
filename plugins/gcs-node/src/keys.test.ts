import { normalizeKey, normalizePrefix } from './keys';

describe('normalizeKey', () => {
  it('strips leading slashes', () => {
    expect(normalizeKey('/a/b.txt')).toBe('a/b.txt');
  });

  it.each(['', '/', 'a/../b', '../a', 'a/./b', 'a//b', 'a/', 'a\\b', 'a\0b'])(
    'rejects %j',
    key => {
      expect(() => normalizeKey(key)).toThrow(/Invalid key/);
    },
  );

  it('rejects very long keys', () => {
    expect(() => normalizeKey('a'.repeat(1025))).toThrow(/over 1024 bytes/);
  });
});

describe('normalizePrefix', () => {
  it('gives empty or slash-terminated prefixes', () => {
    expect(normalizePrefix('')).toBe('');
    expect(normalizePrefix('/')).toBe('');
    expect(normalizePrefix('/a/b')).toBe('a/b/');
    expect(normalizePrefix('a/')).toBe('a/');
  });

  it('rejects traversal', () => {
    expect(() => normalizePrefix('a/../b')).toThrow(/Invalid prefix/);
  });
});
