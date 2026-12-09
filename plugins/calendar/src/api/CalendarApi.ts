import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  CalendarEvent,
  EventInput,
  EventOccurrence,
  OccurrenceExceptionInput,
} from '@beverts312/backstage-plugin-calendar-common';

/**
 * Which occurrences to list: those overlapping `[from, to)`, optionally only
 * in one category or linked to one catalog entity.
 *
 * @public
 */
export interface ListOccurrencesQuery {
  from: Date;
  to: Date;
  category?: string;
  entityRef?: string;
}

/**
 * Reads and changes company events through the calendar backend.
 *
 * @public
 */
export interface CalendarApi {
  /** Occurrences overlapping a range, sorted by start. */
  listOccurrences(query: ListOccurrencesQuery): Promise<EventOccurrence[]>;
  getEvent(eventId: string): Promise<CalendarEvent>;
  /** Needs `calendar.event.create`. */
  createEvent(input: EventInput): Promise<CalendarEvent>;
  /** Needs `calendar.event.update`. */
  updateEvent(eventId: string, input: EventInput): Promise<CalendarEvent>;
  /** Needs `calendar.event.delete`. */
  deleteEvent(eventId: string): Promise<void>;
  /** Cancels or changes one occurrence. Needs `calendar.event.update`. */
  updateOccurrence(
    eventId: string,
    input: OccurrenceExceptionInput,
  ): Promise<CalendarEvent>;
  /** Undoes the change to one occurrence. Needs `calendar.event.update`. */
  restoreOccurrence(
    eventId: string,
    originalStart: string,
  ): Promise<CalendarEvent>;
}

/**
 * The API reference for {@link CalendarApi}.
 *
 * @public
 */
export const calendarApiRef = createApiRef<CalendarApi>({
  id: 'plugin.calendar.api',
});
