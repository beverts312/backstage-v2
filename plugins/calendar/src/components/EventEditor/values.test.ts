import { CalendarEvent } from '@beverts312/backstage-plugin-calendar-common';
import {
  EventFormValues,
  eventToValues,
  newEventValues,
  validateEvent,
} from './values';

const values = (o: Partial<EventFormValues> = {}): EventFormValues => ({
  ...newEventValues('2026-12-21'),
  title: 'Standup',
  timeZone: 'America/Denver',
  ...o,
});

const event = (o: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'e1',
  title: 'Standup',
  description: '',
  allDay: false,
  start: '2026-12-21T16:00:00.000Z',
  end: '2026-12-21T16:15:00.000Z',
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
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...o,
});

describe('validateEvent', () => {
  it('builds a timed event in its time zone', () => {
    expect(validateEvent(values()).input).toEqual({
      title: 'Standup',
      description: null,
      allDay: false,
      start: '2026-12-21T09:00:00-07:00',
      end: '2026-12-21T10:00:00-07:00',
      timeZone: 'America/Denver',
      rrule: null,
      location: null,
      url: null,
      category: null,
      ownerRef: null,
      entityRefs: [],
    });
  });

  it('makes the end of an all-day event the day after the last day', () => {
    const { input } = validateEvent(
      values({ allDay: true, startDate: '2026-12-24', endDate: '2026-12-26' }),
    );
    expect(input).toMatchObject({ start: '2026-12-24', end: '2026-12-27' });
  });

  it('builds repeat rules', () => {
    // 21 December 2026 is a Monday.
    expect(validateEvent(values({ repeat: 'WEEKLY' })).input?.rrule).toBe(
      'FREQ=WEEKLY;BYDAY=MO',
    );
    expect(
      validateEvent(values({ repeat: 'MONTHLY', until: '2027-06-30' })).input
        ?.rrule,
    ).toBe('FREQ=MONTHLY;UNTIL=20270630');
    expect(
      validateEvent(
        values({ repeat: 'custom', customRule: 'FREQ=WEEKLY;BYDAY=MO,WE' }),
      ).input?.rrule,
    ).toBe('FREQ=WEEKLY;BYDAY=MO,WE');
  });

  it('splits entity refs', () => {
    expect(
      validateEvent(values({ entityRefs: 'component:orders,\nsystem:shop' }))
        .input?.entityRefs,
    ).toEqual(['component:orders', 'system:shop']);
  });

  it('reports errors on the fields they belong to', () => {
    expect(
      validateEvent(values({ title: '', endTime: '08:00' })).errors,
    ).toMatchObject({
      title: expect.any(String),
      endDate: 'Must be after start',
    });
    expect(
      validateEvent(values({ repeat: 'custom', customRule: 'FREQ=HOURLY' }))
        .errors.repeat,
    ).toMatch(/DAILY/);
    expect(
      validateEvent(values({ category: 'party' }), ['holiday']).errors.category,
    ).toMatch(/holiday/);
    expect(validateEvent(values({ startTime: '' })).errors.startDate).toBe(
      'Enter a start date and time',
    );
  });
});

describe('eventToValues', () => {
  it('shows times in the event time zone', () => {
    expect(eventToValues(event())).toMatchObject({
      startDate: '2026-12-21',
      startTime: '09:00',
      endTime: '09:15',
      repeat: 'none',
    });
  });

  it('shows the last day of an all-day event', () => {
    expect(
      eventToValues(
        event({ allDay: true, start: '2026-12-24', end: '2026-12-27' }),
      ),
    ).toMatchObject({ startDate: '2026-12-24', endDate: '2026-12-26' });
  });

  it.each([
    ['FREQ=WEEKLY;BYDAY=MO', { repeat: 'WEEKLY', until: '' }],
    ['FREQ=DAILY;UNTIL=20270101', { repeat: 'DAILY', until: '2027-01-01' }],
    [
      'FREQ=WEEKLY;BYDAY=TU',
      { repeat: 'custom', customRule: 'FREQ=WEEKLY;BYDAY=TU' },
    ],
    ['FREQ=MONTHLY;BYDAY=1MO', { repeat: 'custom' }],
  ])('reads %s', (rrule, expected) => {
    expect(eventToValues(event({ rrule }))).toMatchObject(expected);
  });

  it('round-trips through validateEvent', () => {
    const original = event({
      rrule: 'FREQ=WEEKLY;BYDAY=MO',
      entityRefs: ['component:default/orders'],
    });
    const { input } = validateEvent(eventToValues(original));
    expect(input).toMatchObject({
      start: '2026-12-21T09:00:00-07:00',
      end: '2026-12-21T09:15:00-07:00',
      rrule: 'FREQ=WEEKLY;BYDAY=MO',
      entityRefs: ['component:default/orders'],
    });
  });
});
