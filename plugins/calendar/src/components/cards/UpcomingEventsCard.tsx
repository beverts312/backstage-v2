import { CalendarCard } from './CalendarCard';
import { UpcomingEvents, UpcomingEventsProps } from './UpcomingEvents';

/**
 * Props for {@link UpcomingEventsCard}.
 *
 * @public
 */
export interface UpcomingEventsCardProps extends UpcomingEventsProps {
  /** Defaults to "Upcoming events". */
  title?: string;
}

/**
 * A card with the next company events.
 *
 * @public
 */
export function UpcomingEventsCard(props: UpcomingEventsCardProps) {
  const { title = 'Upcoming events', ...rest } = props;
  return (
    <CalendarCard title={title}>
      <UpcomingEvents {...rest} />
    </CalendarCard>
  );
}
