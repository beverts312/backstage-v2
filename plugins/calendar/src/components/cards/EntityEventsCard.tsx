import { stringifyEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { EventList } from '../EventList';
import { CalendarCard } from './CalendarCard';
import { useCalendarLinks } from './useCalendarLinks';
import { UpcomingOptions, useUpcoming } from './useUpcoming';

/**
 * Props for {@link EntityEventsCard}.
 *
 * @public
 */
export interface EntityEventsCardProps
  extends Omit<UpcomingOptions, 'entityRef'> {
  /** Defaults to "Upcoming events". */
  title?: string;
}

/**
 * The next events related to the current catalog entity, for entity pages.
 * Shows nothing when there are none, so it can go on every entity page.
 *
 * @public
 */
export function EntityEventsCard(props: EntityEventsCardProps) {
  const { title = 'Upcoming events', ...options } = props;
  const { entity } = useEntity();
  const { occurrenceHref } = useCalendarLinks();
  const { value, error } = useUpcoming({
    ...options,
    entityRef: stringifyEntityRef(entity),
  });
  // An entity page should not show calendar errors or a spinner for a card
  // that is usually empty.
  if (error || !value?.length) {
    return null;
  }
  return (
    <CalendarCard title={title}>
      <EventList occurrences={value} hrefFor={occurrenceHref} />
    </CalendarCard>
  );
}
