import {
  eventInputSchema,
  occurrenceExceptionInputSchema,
} from '@beverts312/backstage-plugin-calendar-common';
import { DateTime } from 'luxon';
import { seedCategories, seedEvents } from './calendarData';

const NOW = new Date('2026-12-09T15:00:00Z');

describe('calendar seed data', () => {
  const events = seedEvents(NOW);
  const schema = eventInputSchema({ categories: seedCategories });

  it.each(events.map(event => [event.title, event] as const))(
    '%s is a valid event',
    (_title, { exceptions, ...input }) => {
      const result = schema.safeParse(input);
      expect(result.error?.issues).toBeUndefined();
      for (const exception of exceptions ?? []) {
        const parsed = occurrenceExceptionInputSchema(
          input.allDay ?? false,
        ).safeParse(exception);
        expect(parsed.error?.issues).toBeUndefined();
      }
    },
  );

  it('has unique titles', () => {
    const titles = events.map(event => event.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('has one-off, all-day and recurring events in every category', () => {
    expect(events.some(e => !e.rrule && !e.allDay)).toBe(true);
    expect(events.some(e => !e.rrule && e.allDay)).toBe(true);
    expect(events.some(e => e.rrule && e.allDay)).toBe(true);
    expect(events.some(e => e.rrule && !e.allDay)).toBe(true);
    expect(new Set(events.map(e => e.category))).toEqual(
      new Set(seedCategories),
    );
  });

  it('changes only later dates of the weekly series, at its local time', () => {
    const series = events.filter(e => e.exceptions?.length);
    expect(series).toHaveLength(1);
    const [event] = series;
    expect(event.rrule).toBe('FREQ=WEEKLY;BYDAY=TU');
    const start = DateTime.fromISO(event.start, { zone: event.timeZone });
    for (const { originalStart } of event.exceptions!) {
      const original = DateTime.fromISO(originalStart, {
        zone: event.timeZone,
      });
      expect(original > DateTime.fromJSDate(NOW)).toBe(true);
      expect(original.weekday).toBe(start.weekday);
      expect(original.toFormat('HH:mm')).toBe(start.toFormat('HH:mm'));
    }
  });

  it('has upcoming events within a month of now', () => {
    const soon = NOW.getTime() + 30 * 24 * 60 * 60 * 1000;
    const upcoming = events.filter(e => {
      const start = new Date(e.start).getTime();
      return !e.rrule && start > NOW.getTime() && start < soon;
    });
    expect(upcoming.map(e => e.title)).toEqual([
      'Payments API 2.0 release',
      'Incident response training',
      'Office closed for the move',
    ]);
  });
});
