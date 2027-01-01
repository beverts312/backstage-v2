import { combineRelationships, hasEnded } from './relationship';

describe('hasEnded', () => {
  const now = new Date(2026, 5, 15);
  it.each([
    [undefined, false],
    ['2026', true],
    ['2026-06', true],
    ['2026-06-15', true],
    ['2026-06-16', false],
    ['2026-07', false],
    ['2027', false],
  ])('goes by the day for the end %s', (end, expected) => {
    expect(hasEnded({ end }, now)).toBe(expected);
  });
});

describe('combineRelationships', () => {
  it('adds what is only in the second one', () => {
    expect(
      combineRelationships({ start: '2015' }, { start: '2014', end: '2019' }),
    ).toEqual({ start: '2015', end: '2019' });
    expect(combineRelationships({}, {})).toEqual({});
  });

  it('keeps the first one if they disagree', () => {
    expect(combineRelationships({ start: '2020' }, { end: '2019' })).toEqual({
      start: '2020',
    });
  });
});
