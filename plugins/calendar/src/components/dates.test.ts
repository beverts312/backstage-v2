import { EventOccurrence } from '@beverts312/backstage-plugin-calendar-common';
import { Settings } from 'luxon';
import {
  formatOccurrenceTime,
  formatOccurrenceWhen,
  occurrenceDays,
  occurrencesByDay,
  shiftAnchor,
  viewRange,
  viewTitle,
} from './dates';

const occurrence = (o: Partial<EventOccurrence>): EventOccurrence => ({
  eventId: 'e1',
  originalStart: '2026-12-21T16:00:00.000Z',
  title: 'Standup',
  description: '',
  allDay: false,
  start: '2026-12-21T16:00:00.000Z',
  end: '2026-12-21T16:15:00.000Z',
  timeZone: 'America/Denver',
  location: null,
  url: null,
  category: null,
  ownerRef: null,
  entityRefs: [],
  recurring: false,
  modified: false,
  ...o,
});

describe('dates', () => {
  beforeAll(() => {
    Settings.defaultZone = 'America/Denver';
    Settings.defaultLocale = 'en-US';
  });
  afterAll(() => {
    Settings.defaultZone = 'system';
    Settings.defaultLocale = undefined as any;
  });

  it('covers six weeks from the Monday before the 1st in month view', () => {
    const { days, from, to } = viewRange('month', '2026-12-15');
    expect(days).toHaveLength(42);
    expect(days[0]).toBe('2026-11-30');
    expect(days[41]).toBe('2027-01-10');
    expect(from.toISOString()).toBe('2026-11-30T07:00:00.000Z');
    expect(to.toISOString()).toBe('2027-01-11T07:00:00.000Z');
  });

  it('covers Monday to Sunday in week view', () => {
    const { days } = viewRange('week', '2026-12-24');
    expect(days).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
  });

  it('covers 30 days from the anchor in agenda view', () => {
    const { days } = viewRange('agenda', '2026-12-24');
    expect(days[0]).toBe('2026-12-24');
    expect(days).toHaveLength(30);
  });

  it('moves by a month, week or agenda length', () => {
    expect(shiftAnchor('month', '2026-01-31', 1)).toBe('2026-02-28');
    expect(shiftAnchor('week', '2026-12-24', -1)).toBe('2026-12-17');
    expect(shiftAnchor('agenda', '2026-12-01', 1)).toBe('2026-12-31');
  });

  it('titles views', () => {
    expect(viewTitle('month', '2026-12-15')).toBe('December 2026');
    expect(viewTitle('week', '2026-12-24')).toBe('Dec 21 – Dec 27, 2026');
  });

  it('places timed occurrences on local days', () => {
    // 23:30 Denver on the 21st is 06:30 UTC on the 22nd.
    expect(
      occurrenceDays(
        occurrence({
          start: '2026-12-22T06:30:00.000Z',
          end: '2026-12-22T07:00:00.000Z',
        }),
      ),
    ).toEqual(['2026-12-21']);
  });

  it('does not count the day an occurrence ends at midnight', () => {
    expect(
      occurrenceDays(
        occurrence({
          start: '2026-12-21T22:00:00.000Z',
          end: '2026-12-22T07:00:00.000Z', // midnight in Denver
        }),
      ),
    ).toEqual(['2026-12-21']);
  });

  it('uses the dates of all-day occurrences, with an exclusive end', () => {
    expect(
      occurrenceDays(
        occurrence({ allDay: true, start: '2026-12-24', end: '2026-12-27' }),
      ),
    ).toEqual(['2026-12-24', '2026-12-25', '2026-12-26']);
  });

  it('groups occurrences by day', () => {
    const a = occurrence({ title: 'A' });
    const b = occurrence({
      title: 'B',
      allDay: true,
      start: '2026-12-21',
      end: '2026-12-23',
    });
    const byDay = occurrencesByDay([a, b]);
    expect(byDay.get('2026-12-21')?.map(o => o.title)).toEqual(['A', 'B']);
    expect(byDay.get('2026-12-22')?.map(o => o.title)).toEqual(['B']);
  });

  it('formats times', () => {
    expect(formatOccurrenceTime(occurrence({}))).toBe('9:00 AM – 9:15 AM');
    expect(
      formatOccurrenceTime(
        occurrence({ allDay: true, start: '2026-12-24', end: '2026-12-25' }),
      ),
    ).toBe('All day');
    expect(
      formatOccurrenceTime(
        occurrence({ allDay: true, start: '2026-12-24', end: '2026-12-27' }),
      ),
    ).toBe('Thu, Dec 24 – Sat, Dec 26');
    expect(formatOccurrenceWhen(occurrence({}))).toBe(
      'Mon, Dec 21, 9:00 AM – 9:15 AM',
    );
  });
});
