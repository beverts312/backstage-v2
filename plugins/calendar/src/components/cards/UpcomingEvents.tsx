import { Progress, ResponseErrorPanel } from '@backstage/core-components';
import { EventList } from '../EventList';
import { useCalendarLinks } from './useCalendarLinks';
import { UpcomingOptions, useUpcoming } from './useUpcoming';

/**
 * Props for {@link UpcomingEvents}.
 *
 * @public
 */
export interface UpcomingEventsProps extends UpcomingOptions {
  /** Shown when there are no events. */
  emptyMessage?: string;
}

/**
 * The next company events, grouped by day, each linking to the calendar
 * page. Without a card around it, e.g. for a home page widget.
 *
 * @public
 */
export function UpcomingEvents(props: UpcomingEventsProps) {
  const { emptyMessage, ...options } = props;
  const { occurrenceHref } = useCalendarLinks();
  const { value, loading, error } = useUpcoming(options);
  if (error) {
    return <ResponseErrorPanel error={error} />;
  }
  if (loading) {
    return <Progress />;
  }
  return (
    <EventList
      occurrences={value ?? []}
      hrefFor={occurrenceHref}
      emptyMessage={emptyMessage}
    />
  );
}
