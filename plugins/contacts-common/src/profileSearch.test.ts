import { isSameProfile, isSearchableUsername } from './profileSearch';

describe('isSearchableUsername', () => {
  it.each(['jane', 'jane.example-1', '_jane', 'zoë', 'a'.repeat(64)])(
    'takes %s',
    name => expect(isSearchableUsername(name)).toBe(true),
  );
  it.each(['', '-jane', '..', 'a/b', 'a b', '@jane', 'a?b', 'a'.repeat(65)])(
    'refuses "%s"',
    name => expect(isSearchableUsername(name)).toBe(false),
  );
});

describe('isSameProfile', () => {
  it.each([
    ['https://github.com/jane', 'https://www.github.com/Jane/', true],
    ['http://twitter.com/jane', 'https://x.com/jane', true],
    ['https://github.com/jane', 'https://gitlab.com/jane', false],
    ['https://github.com/jane', 'https://github.com/janet', false],
    ['https://news.example/user?id=a', 'https://news.example/user?id=b', false],
    ['nonsense', 'https://github.com/jane', false],
  ])('of %s and %s', (a, b, expected) => {
    expect(isSameProfile(a, b)).toBe(expected);
  });
});
