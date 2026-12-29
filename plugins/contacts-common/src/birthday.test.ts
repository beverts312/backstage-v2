import { getBirthday } from './birthday';

/** In the local time zone, as the user's clock has it. */
const at = (y: number, m: number, d: number, h = 12) =>
  new Date(y, m - 1, d, h, 30);

describe('getBirthday', () => {
  it.each([
    ['the day before', at(2026, 6, 13), 1, 35],
    ['the day itself', at(2026, 6, 14), 0, 36],
    ['the day after', at(2026, 6, 15), 364, 36],
    ['the last day of the year', at(2026, 12, 31), 165, 36],
    ['before a leap day', at(2027, 12, 31), 166, 37],
  ])('counts from %s', (_, now, daysUntil, age) => {
    expect(getBirthday('1990-06-14', now)).toEqual({
      year: 1990,
      month: 6,
      day: 14,
      daysUntil,
      age,
    });
  });

  it('is the same all day, whatever the time zone', () => {
    for (const hour of [0, 23]) {
      expect(getBirthday('06-14', at(2026, 6, 14, hour))?.daysUntil).toBe(0);
    }
  });

  it('has no age without a year, or before birth', () => {
    expect(getBirthday('06-14', at(2026, 6, 1))).toEqual({
      month: 6,
      day: 14,
      daysUntil: 13,
    });
    expect(getBirthday('2030-06-14', at(2026, 6, 1))?.age).toBeUndefined();
    expect(getBirthday('2026-01-01', at(2026, 6, 1))?.age).toBe(0);
  });

  it('has 29 February on 1 March in other years', () => {
    expect(getBirthday('1988-02-29', at(2028, 2, 29))).toMatchObject({
      daysUntil: 0,
      age: 40,
    });
    expect(getBirthday('1988-02-29', at(2027, 2, 28))).toMatchObject({
      daysUntil: 1,
      age: 38,
    });
    expect(getBirthday('02-29', at(2027, 3, 1))?.daysUntil).toBe(0);
    // The next one is in a leap year.
    expect(getBirthday('02-29', at(2027, 3, 2))?.daysUntil).toBe(364);
  });

  it('is nothing for anything else', () => {
    expect(getBirthday('June 14')).toBeUndefined();
  });
});
