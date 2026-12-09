import { CalendarEvent } from '@beverts312/backstage-plugin-calendar-common';
import {
  eventBounds,
  expandOccurrences,
  isSeriesOccurrence,
} from './recurrence';

function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    title: 'Standup',
    description: '',
    allDay: false,
    // Monday 26 October 2026, 09:00 in Denver (MDT, UTC-6).
    start: '2026-10-26T15:00:00.000Z',
    end: '2026-10-26T15:15:00.000Z',
    timeZone: 'America/Denver',
    rrule: null,
    location: null,
    url: null,
    category: null,
    ownerRef: null,
    entityRefs: [],
    exceptions: [],
    createdBy: 'user:default/alice',
    updatedBy: 'user:default/alice',
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

const range = (from: string, to: string) =>
  [new Date(from), new Date(to)] as const;

describe('expandOccurrences', () => {
  it('returns a one-off event that overlaps the range', () => {
    const occurrences = expandOccurrences(
      [event()],
      ...range('2026-10-26T15:10:00Z', '2026-10-27T00:00:00Z'),
    );
    expect(occurrences).toEqual([
      expect.objectContaining({
        originalStart: '2026-10-26T15:00:00.000Z',
        start: '2026-10-26T15:00:00.000Z',
        end: '2026-10-26T15:15:00.000Z',
        recurring: false,
        modified: false,
      }),
    ]);
  });

  it('treats the range as half-open', () => {
    expect(
      expandOccurrences(
        [event()],
        ...range('2026-10-26T15:15:00Z', '2026-10-27T00:00:00Z'),
      ),
    ).toEqual([]);
    expect(
      expandOccurrences(
        [event()],
        ...range('2026-10-26T00:00:00Z', '2026-10-26T15:00:00Z'),
      ),
    ).toEqual([]);
  });

  it('keeps the local time of a weekly event across a DST change', () => {
    // Denver leaves daylight saving time on Sunday 1 November 2026.
    const occurrences = expandOccurrences(
      [event({ rrule: 'FREQ=WEEKLY;BYDAY=MO' })],
      ...range('2026-10-25T00:00:00Z', '2026-11-10T00:00:00Z'),
    );
    expect(occurrences.map(o => o.start)).toEqual([
      '2026-10-26T15:00:00.000Z', // 09:00 MDT
      '2026-11-02T16:00:00.000Z', // 09:00 MST
      '2026-11-09T16:00:00.000Z',
    ]);
    expect(occurrences.map(o => o.end)).toEqual([
      '2026-10-26T15:15:00.000Z',
      '2026-11-02T16:15:00.000Z',
      '2026-11-09T16:15:00.000Z',
    ]);
    expect(occurrences.every(o => o.recurring)).toBe(true);
  });

  it('keeps the local time going into daylight saving time', () => {
    // Denver starts daylight saving time on Sunday 8 March 2026.
    const occurrences = expandOccurrences(
      [
        event({
          start: '2026-03-02T16:00:00.000Z', // Monday 09:00 MST
          end: '2026-03-02T17:00:00.000Z',
          rrule: 'FREQ=WEEKLY',
        }),
      ],
      ...range('2026-03-01T00:00:00Z', '2026-03-12T00:00:00Z'),
    );
    expect(occurrences.map(o => o.start)).toEqual([
      '2026-03-02T16:00:00.000Z',
      '2026-03-09T15:00:00.000Z', // 09:00 MDT
    ]);
  });

  it('includes an occurrence that started before the range', () => {
    const occurrences = expandOccurrences(
      [
        event({
          start: '2026-10-26T15:00:00.000Z',
          end: '2026-10-28T15:00:00.000Z', // two days long
          rrule: 'FREQ=WEEKLY',
        }),
      ],
      ...range('2026-11-03T00:00:00Z', '2026-11-04T00:00:00Z'),
    );
    expect(occurrences.map(o => o.start)).toEqual(['2026-11-02T16:00:00.000Z']);
  });

  it('stops at COUNT', () => {
    const occurrences = expandOccurrences(
      [event({ rrule: 'FREQ=DAILY;COUNT=3' })],
      ...range('2026-10-01T00:00:00Z', '2026-12-01T00:00:00Z'),
    );
    expect(occurrences).toHaveLength(3);
  });

  it('includes an occurrence on a date-only UNTIL', () => {
    const occurrences = expandOccurrences(
      [event({ rrule: 'FREQ=DAILY;UNTIL=20261028' })],
      ...range('2026-10-01T00:00:00Z', '2026-12-01T00:00:00Z'),
    );
    expect(occurrences.map(o => o.originalStart)).toEqual([
      '2026-10-26T15:00:00.000Z',
      '2026-10-27T15:00:00.000Z',
      '2026-10-28T15:00:00.000Z',
    ]);
  });

  it('treats a UNTIL with a time as UTC', () => {
    const occurrences = expandOccurrences(
      [event({ rrule: 'FREQ=DAILY;UNTIL=20261027T150000Z' })],
      ...range('2026-10-01T00:00:00Z', '2026-12-01T00:00:00Z'),
    );
    expect(occurrences).toHaveLength(2);
  });

  it('expands all-day events by date', () => {
    const occurrences = expandOccurrences(
      [
        event({
          title: 'Company holiday',
          allDay: true,
          start: '2026-12-24',
          end: '2026-12-26',
          rrule: 'FREQ=YEARLY',
        }),
      ],
      ...range('2026-01-01T00:00:00Z', '2028-01-01T00:00:00Z'),
    );
    expect(occurrences.map(o => [o.start, o.end])).toEqual([
      ['2026-12-24', '2026-12-26'],
      ['2027-12-24', '2027-12-26'],
    ]);
  });

  it('checks all-day events against the range in their time zone', () => {
    const holiday = event({
      allDay: true,
      start: '2026-12-24',
      end: '2026-12-25',
      timeZone: 'America/Denver',
    });
    // 24 December in Denver is 07:00 UTC on the 24th to 07:00 on the 25th.
    expect(
      expandOccurrences(
        [holiday],
        ...range('2026-12-24T00:00:00Z', '2026-12-24T07:00:00Z'),
      ),
    ).toEqual([]);
    expect(
      expandOccurrences(
        [holiday],
        ...range('2026-12-25T06:59:00Z', '2026-12-26T00:00:00Z'),
      ),
    ).toHaveLength(1);
  });

  it('leaves out cancelled occurrences and applies changes', () => {
    const occurrences = expandOccurrences(
      [
        event({
          rrule: 'FREQ=WEEKLY;COUNT=4',
          exceptions: [
            {
              originalStart: '2026-11-02T16:00:00.000Z',
              cancelled: true,
              overrides: null,
            },
            {
              originalStart: '2026-11-09T16:00:00.000Z',
              cancelled: false,
              overrides: {
                title: 'Standup (moved)',
                start: '2026-11-10T16:00:00.000Z',
                end: '2026-11-10T16:30:00.000Z',
                location: 'Room 4',
              },
            },
          ],
        }),
      ],
      ...range('2026-10-01T00:00:00Z', '2026-12-01T00:00:00Z'),
    );
    expect(
      occurrences.map(o => [o.originalStart, o.start, o.title, o.modified]),
    ).toEqual([
      [
        '2026-10-26T15:00:00.000Z',
        '2026-10-26T15:00:00.000Z',
        'Standup',
        false,
      ],
      [
        '2026-11-09T16:00:00.000Z',
        '2026-11-10T16:00:00.000Z',
        'Standup (moved)',
        true,
      ],
      [
        '2026-11-16T16:00:00.000Z',
        '2026-11-16T16:00:00.000Z',
        'Standup',
        false,
      ],
    ]);
    expect(occurrences[1].location).toBe('Room 4');
  });

  it('finds an occurrence moved into the range from outside it', () => {
    const occurrences = expandOccurrences(
      [
        event({
          rrule: 'FREQ=WEEKLY',
          exceptions: [
            {
              originalStart: '2026-10-26T15:00:00.000Z',
              cancelled: false,
              overrides: {
                start: '2026-12-01T16:00:00.000Z',
                end: '2026-12-01T16:15:00.000Z',
              },
            },
          ],
        }),
      ],
      ...range('2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z'),
    );
    expect(occurrences.map(o => o.originalStart)).toEqual([
      '2026-10-26T15:00:00.000Z',
    ]);
  });

  it('sorts occurrences of several events by start', () => {
    const occurrences = expandOccurrences(
      [
        event({
          title: 'Late',
          start: '2026-10-26T20:00:00.000Z',
          end: '2026-10-26T21:00:00.000Z',
        }),
        event({ title: 'Early', rrule: 'FREQ=DAILY;COUNT=2' }),
      ],
      ...range('2026-10-26T00:00:00Z', '2026-10-28T00:00:00Z'),
    );
    expect(occurrences.map(o => o.title)).toEqual(['Early', 'Late', 'Early']);
  });

  it('refuses a range with too many occurrences', () => {
    expect(() =>
      expandOccurrences(
        [event({ rrule: 'FREQ=DAILY' })],
        ...range('2026-10-01T00:00:00Z', '2026-12-31T00:00:00Z'),
        10,
      ),
    ).toThrow(/more than 10 occurrences/);
  });
});

describe('isSeriesOccurrence', () => {
  const weekly = event({ rrule: 'FREQ=WEEKLY;BYDAY=MO' });

  it('matches occurrences of the series', () => {
    expect(isSeriesOccurrence(weekly, '2026-10-26T15:00:00.000Z')).toBe(true);
    expect(isSeriesOccurrence(weekly, '2026-11-02T16:00:00.000Z')).toBe(true);
  });

  it('rejects other times', () => {
    expect(isSeriesOccurrence(weekly, '2026-11-02T15:00:00.000Z')).toBe(false);
    expect(isSeriesOccurrence(weekly, '2026-10-27T15:00:00.000Z')).toBe(false);
  });

  it('matches only the start of a one-off event', () => {
    expect(isSeriesOccurrence(event(), '2026-10-26T15:00:00.000Z')).toBe(true);
    expect(isSeriesOccurrence(event(), '2026-11-02T16:00:00.000Z')).toBe(false);
  });

  it('matches all-day occurrences by date', () => {
    const yearly = event({
      allDay: true,
      start: '2026-12-24',
      end: '2026-12-25',
      rrule: 'FREQ=YEARLY',
    });
    expect(isSeriesOccurrence(yearly, '2027-12-24')).toBe(true);
    expect(isSeriesOccurrence(yearly, '2027-12-25')).toBe(false);
  });
});

describe('eventBounds', () => {
  it('pads a one-off event by a day', () => {
    expect(eventBounds(event())).toEqual({
      start: new Date('2026-10-25T15:00:00.000Z'),
      end: new Date('2026-10-27T15:15:00.000Z'),
    });
  });

  it('has no end for an endless series', () => {
    expect(eventBounds(event({ rrule: 'FREQ=WEEKLY' })).end).toBeUndefined();
  });

  it('ends after the last occurrence of a finite series', () => {
    expect(eventBounds(event({ rrule: 'FREQ=WEEKLY;COUNT=2' })).end).toEqual(
      new Date('2026-11-03T16:15:00.000Z'),
    );
  });

  it('covers occurrences moved outside the series', () => {
    const bounds = eventBounds(
      event({
        rrule: 'FREQ=WEEKLY;COUNT=2',
        exceptions: [
          {
            originalStart: '2026-11-02T16:00:00.000Z',
            cancelled: false,
            overrides: {
              start: '2027-01-04T16:00:00.000Z',
              end: '2027-01-04T17:00:00.000Z',
            },
          },
        ],
      }),
    );
    expect(bounds.end).toEqual(new Date('2027-01-05T17:00:00.000Z'));
  });
});
