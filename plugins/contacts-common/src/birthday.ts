/** A birthday, and when it is next. @public */
export interface Birthday {
  /** Of birth, if it is known. */
  year?: number;
  /** From 1. */
  month: number;
  day: number;
  /** 0 if it is today. */
  daysUntil: number;
  /** How old they are, if the year is known. */
  age?: number;
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * Reads a `birthday` of {@link PersonDetails}. Returns `undefined` if it isn't one.
 *
 * A birthday is a day in the calendar rather than a moment, so it goes by what day
 * it is where the user is. Someone born on 29 February has it on 1 March in other
 * years.
 *
 * @param now - Its date in the local time zone is today.
 * @public
 */
export function getBirthday(
  birthday: string,
  now: Date = new Date(),
): Birthday | undefined {
  const match = birthday.match(/^(?:(\d{4})-)?(\d{2})-(\d{2})$/);
  if (!match) {
    return undefined;
  }
  const year = match[1] ? Number(match[1]) : undefined;
  const [month, day] = [Number(match[2]), Number(match[3])];

  // Both in UTC, where every day has 24 hours.
  const thisYear = now.getFullYear();
  const today = Date.UTC(thisYear, now.getMonth(), now.getDate());
  // 29 February becomes 1 March by itself.
  const inYear = (y: number) => Date.UTC(y, month - 1, day);

  const hasBeen = inYear(thisYear) <= today;
  const next = inYear(thisYear) >= today ? thisYear : thisYear + 1;
  const age =
    year === undefined ? undefined : thisYear - year - (hasBeen ? 0 : 1);
  return {
    year,
    month,
    day,
    daysUntil: Math.round((inYear(next) - today) / DAY_MS),
    // A date in the future is a mistake.
    age: age !== undefined && age >= 0 ? age : undefined,
  };
}
