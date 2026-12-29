import { Birthday } from '@beverts312/backstage-plugin-contacts-common';

/** The day of a birthday, with the year if there is one. */
export function formatDate({
  year,
  month,
  day,
}: Pick<Birthday, 'year' | 'month' | 'day'>) {
  // In UTC on both sides, so that it can't become the day before. 2000 has a
  // 29 February.
  return new Date(Date.UTC(year ?? 2000, month - 1, day)).toLocaleDateString(
    undefined,
    {
      timeZone: 'UTC',
      month: 'long',
      day: 'numeric',
      year: year === undefined ? undefined : 'numeric',
    },
  );
}
