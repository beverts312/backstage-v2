import { useRouteRef } from '@backstage/frontend-plugin-api';
import { EventOccurrence } from '@beverts312/backstage-plugin-calendar-common';
import { useCallback } from 'react';
import { rootRouteRef } from '../../routes';
import { occurrenceSpan } from '../dates';

/**
 * Links into the calendar page: to an occurrence's details and to a day.
 * Both are undefined when the page is not installed.
 */
export function useCalendarLinks() {
  const root = useRouteRef(rootRouteRef)?.();

  const occurrenceHref = useCallback(
    (occurrence: EventOccurrence) => {
      if (!root) {
        return undefined;
      }
      const params = new URLSearchParams({
        view: 'agenda',
        date: occurrenceSpan(occurrence).start.toISODate()!,
        event: occurrence.eventId,
        at: occurrence.originalStart,
      });
      return `${root}?${params}`;
    },
    [root],
  );

  const dayHref = useCallback(
    (day: string) =>
      root
        ? `${root}?${new URLSearchParams({ view: 'agenda', date: day })}`
        : undefined,
    [root],
  );

  return { calendarHref: root, occurrenceHref, dayHref };
}
