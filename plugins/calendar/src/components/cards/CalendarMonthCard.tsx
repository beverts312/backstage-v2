import { CalendarCard } from './CalendarCard';
import { CalendarMonth, CalendarMonthProps } from './CalendarMonth';

/**
 * Props for {@link CalendarMonthCard}.
 *
 * @public
 */
export interface CalendarMonthCardProps extends CalendarMonthProps {
  /** Defaults to "Calendar". */
  title?: string;
}

/**
 * A card with a small month calendar of company events.
 *
 * @public
 */
export function CalendarMonthCard(props: CalendarMonthCardProps) {
  const { title = 'Calendar', ...rest } = props;
  return (
    <CalendarCard title={title}>
      <CalendarMonth {...rest} />
    </CalendarCard>
  );
}
