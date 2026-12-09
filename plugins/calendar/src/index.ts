/**
 * Company calendar page and event components for Backstage.
 *
 * @packageDocumentation
 */

export { calendarPlugin as default } from './plugin';
export { calendarApiRef, CalendarClient } from './api';
export type { CalendarApi, ListOccurrencesQuery } from './api';
export { EventChip } from './components/EventChip';
export type { EventChipProps } from './components/EventChip';
export { EventList } from './components/EventList';
export type { EventListProps } from './components/EventList';
export {
  CalendarMonth,
  CalendarMonthCard,
  EntityEventsCard,
  UpcomingEvents,
  UpcomingEventsCard,
} from './components/cards';
export type {
  CalendarMonthCardProps,
  CalendarMonthProps,
  EntityEventsCardProps,
  UpcomingEventsCardProps,
  UpcomingEventsProps,
} from './components/cards';
