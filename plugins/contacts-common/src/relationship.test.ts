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

  it('only has whom friends met through if they did', () => {
    const through = { met: 'friend', metThrough: 'user:people/tom' } as const;
    expect(combineRelationships({}, through)).toEqual(through);
    expect(combineRelationships({ met: 'friend' }, through)).toEqual(through);
    expect(combineRelationships({ met: 'work' }, through)).toEqual({
      met: 'work',
    });
  });

  it('has each service once, in any order', () => {
    const both = { service: 'Plumber, Electrician' };
    expect(combineRelationships({}, both)).toEqual(both);
    expect(
      combineRelationships({ service: 'Plumber' }, { service: 'Electrician' }),
    ).toEqual(both);
    expect(
      combineRelationships(both, { service: 'electrician, Plumber' }),
    ).toEqual(both);
  });

  it('keeps the first one if they disagree', () => {
    expect(combineRelationships({ start: '2020' }, { end: '2019' })).toEqual({
      start: '2020',
    });
  });
});
