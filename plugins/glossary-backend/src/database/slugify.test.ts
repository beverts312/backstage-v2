import { slugify } from './slugify';

describe('slugify', () => {
  it.each([
    ['Service Level Objective', 'service-level-objective'],
    ['  Single Sign-On  ', 'single-sign-on'],
    ['U.S.A.', 'u-s-a'],
    ['Café crème', 'cafe-creme'],
    ['C++', 'c'],
    ['हिन्दी', 'term'],
    ['---', 'term'],
  ])('turns %j into %j', (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it('limits the length without a trailing hyphen', () => {
    const slug = slugify(`${'a'.repeat(99)} bcd`);
    expect(slug).toBe('a'.repeat(99));
  });
});
