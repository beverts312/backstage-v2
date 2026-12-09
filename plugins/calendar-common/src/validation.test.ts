import {
  eventInputSchema,
  isValidTimeZone,
  normalizeRecurrenceRule,
  occurrenceExceptionInputSchema,
  occurrenceRangeSchema,
} from './validation';

const timed = {
  title: 'All-hands',
  start: '2026-12-15T09:00:00-07:00',
  end: '2026-12-15T10:00:00-07:00',
  timeZone: 'America/Denver',
};

const allDay = {
  title: 'Winter break',
  allDay: true,
  start: '2026-12-24',
  end: '2026-12-27',
  timeZone: 'America/Denver',
};

function issues(result: { success: boolean; error?: { issues: unknown[] } }) {
  return (result.error?.issues ?? []) as { path: unknown[]; message: string }[];
}

describe('isValidTimeZone', () => {
  it.each(['America/Denver', 'Europe/London', 'UTC', 'Asia/Kolkata'])(
    'accepts %s',
    zone => expect(isValidTimeZone(zone)).toBe(true),
  );

  it.each(['', 'Mars/Olympus_Mons', 'America/Nowhere', '+07:00'])(
    'rejects %p',
    zone => expect(isValidTimeZone(zone)).toBe(false),
  );
});

describe('normalizeRecurrenceRule', () => {
  it('upper-cases the rule and drops an RRULE: prefix', () => {
    expect(normalizeRecurrenceRule(' rrule:freq=weekly;byday=mo ')).toBe(
      'FREQ=WEEKLY;BYDAY=MO',
    );
  });

  it.each([
    'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=10',
    'FREQ=MONTHLY;BYDAY=1FR',
    'FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=25',
    'FREQ=DAILY;INTERVAL=2;UNTIL=20261231T000000Z',
    'FREQ=WEEKLY;UNTIL=20261231',
  ])('accepts %s', rule => {
    expect(normalizeRecurrenceRule(rule)).toBe(rule);
  });

  it.each([
    ['', /empty/],
    ['BYDAY=MO', /FREQ/],
    ['FREQ=HOURLY', /YEARLY, MONTHLY, WEEKLY or DAILY/],
    ['FREQ=MINUTELY', /YEARLY, MONTHLY, WEEKLY or DAILY/],
    ['FREQ=WEEKLY;FOO=1', /Invalid recurrence rule/],
    ['FREQ=WEEKLY;BYDAY=XX', /BYWEEKDAY/],
    ['FREQ=WEEKLY;COUNT=0', /COUNT/],
    ['FREQ=WEEKLY;INTERVAL=0', /INTERVAL/],
    ['DTSTART:20261215T090000Z\nRRULE:FREQ=WEEKLY', /single RRULE line/],
    ['FREQ=WEEKLY;DTSTART=20261215T090000Z', /DTSTART/],
    ['FREQ=WEEKLY;TZID=America/Denver', /TZID/],
  ])('rejects %p', (rule, message) => {
    expect(() => normalizeRecurrenceRule(rule)).toThrow(message);
  });
});

describe('eventInputSchema', () => {
  it('normalises a timed event', () => {
    expect(
      eventInputSchema().parse({
        ...timed,
        title: '  All-hands  ',
        rrule: 'freq=monthly;byday=1tu',
        location: '  ',
        url: 'https://meet.example.com/all-hands',
        ownerRef: 'Group:People-Ops',
        entityRefs: [
          'component:orders',
          'Component:default/orders',
          'system:shop',
        ],
      }),
    ).toEqual({
      title: 'All-hands',
      description: '',
      allDay: false,
      start: '2026-12-15T16:00:00.000Z',
      end: '2026-12-15T17:00:00.000Z',
      timeZone: 'America/Denver',
      rrule: 'FREQ=MONTHLY;BYDAY=1TU',
      location: null,
      url: 'https://meet.example.com/all-hands',
      category: null,
      ownerRef: 'group:default/people-ops',
      entityRefs: ['component:default/orders', 'system:default/shop'],
    });
  });

  it('keeps the dates of an all-day event', () => {
    expect(eventInputSchema().parse(allDay)).toMatchObject({
      allDay: true,
      start: '2026-12-24',
      end: '2026-12-27',
    });
  });

  it('accepts an event that crosses a DST change', () => {
    expect(
      eventInputSchema().parse({
        ...timed,
        start: '2026-11-01T01:30:00-06:00',
        end: '2026-11-01T01:30:00-07:00',
      }),
    ).toMatchObject({
      start: '2026-11-01T07:30:00.000Z',
      end: '2026-11-01T08:30:00.000Z',
    });
  });

  it.each([
    [
      { start: '2026-12-15T09:00:00-07:00', end: '2026-12-15T09:00:00-07:00' },
      'end',
      /after start/,
    ],
    [
      { start: '2026-12-15T10:00:00Z', end: '2026-12-15T09:00:00Z' },
      'end',
      /after start/,
    ],
    [
      { start: '2026-12-15T09:00:00', end: '2026-12-15T10:00:00-07:00' },
      'start',
      /offset/,
    ],
    [{ start: '2026-12-15', end: '2026-12-16' }, 'start', /offset/],
    [{ timeZone: 'Mountain Time' }, 'timeZone', /IANA/],
    [{ rrule: 'FREQ=HOURLY' }, 'rrule', /DAILY/],
    [{ url: 'ftp://files.example.com/agenda.pdf' }, 'url', /http/],
    [{ ownerRef: 'component:orders' }, 'ownerRef', /user or group/],
    [{ entityRefs: ['not a ref:'] }, 'entityRefs', /Invalid entity reference/],
    [{ title: '   ' }, 'title', /.+/],
  ])('rejects %p', (overrides, path, message) => {
    const result = eventInputSchema().safeParse({ ...timed, ...overrides });
    expect(result.success).toBe(false);
    expect(issues(result)).toContainEqual(
      expect.objectContaining({
        path: expect.arrayContaining([path]),
        message: expect.stringMatching(message),
      }),
    );
  });

  it.each([
    [{ start: '2026-12-24T00:00:00Z' }, 'start'],
    [{ end: '2026-12-24' }, 'end'],
  ])('rejects all-day %p', (overrides, path) => {
    const result = eventInputSchema().safeParse({ ...allDay, ...overrides });
    expect(result.success).toBe(false);
    expect(issues(result)[0].path).toEqual([path]);
  });

  it('checks categories when they are configured', () => {
    const schema = eventInputSchema({ categories: ['holiday', 'all-hands'] });
    expect(schema.parse({ ...timed, category: 'holiday' }).category).toBe(
      'holiday',
    );
    const result = schema.safeParse({ ...timed, category: 'party' });
    expect(issues(result)[0].message).toMatch(/holiday, all-hands/);
  });

  it('accepts any category when none are configured', () => {
    expect(
      eventInputSchema().parse({ ...timed, category: 'party' }).category,
    ).toBe('party');
  });
});

describe('occurrenceExceptionInputSchema', () => {
  it('cancels an occurrence', () => {
    expect(
      occurrenceExceptionInputSchema(false).parse({
        originalStart: '2026-12-22T09:00:00-07:00',
        cancelled: true,
      }),
    ).toEqual({
      originalStart: '2026-12-22T16:00:00.000Z',
      cancelled: true,
      overrides: null,
    });
  });

  it('moves an occurrence', () => {
    expect(
      occurrenceExceptionInputSchema(false).parse({
        originalStart: '2026-12-22T16:00:00Z',
        overrides: {
          title: 'All-hands (moved)',
          start: '2026-12-23T09:00:00-07:00',
          end: '2026-12-23T10:00:00-07:00',
        },
      }),
    ).toEqual({
      originalStart: '2026-12-22T16:00:00.000Z',
      cancelled: false,
      overrides: {
        title: 'All-hands (moved)',
        start: '2026-12-23T16:00:00.000Z',
        end: '2026-12-23T17:00:00.000Z',
      },
    });
  });

  it('uses dates for all-day events', () => {
    expect(
      occurrenceExceptionInputSchema(true).parse({
        originalStart: '2026-12-24',
        overrides: { start: '2026-12-26', end: '2026-12-27' },
      }).overrides,
    ).toEqual({ start: '2026-12-26', end: '2026-12-27' });
  });

  it.each([
    [
      {
        originalStart: '2026-12-22T16:00:00Z',
        cancelled: true,
        overrides: { title: 'x' },
      },
      /cannot have overrides/,
    ],
    [{ originalStart: '2026-12-22T16:00:00Z' }, /overrides, or set cancelled/],
    [
      { originalStart: '2026-12-22T16:00:00Z', overrides: {} },
      /overrides, or set cancelled/,
    ],
    [
      {
        originalStart: '2026-12-22T16:00:00Z',
        overrides: { start: '2026-12-23T16:00:00Z' },
      },
      /together/,
    ],
    [
      {
        originalStart: '2026-12-22T16:00:00Z',
        overrides: {
          start: '2026-12-23T16:00:00Z',
          end: '2026-12-23T15:00:00Z',
        },
      },
      /after start/,
    ],
    [{ originalStart: '2026-12-22', cancelled: true }, /offset/],
    [
      { originalStart: '2026-12-22T16:00:00Z', overrides: { allDay: true } },
      /.+/,
    ],
  ])('rejects %p', (input, message) => {
    const result = occurrenceExceptionInputSchema(false).safeParse(input);
    expect(result.success).toBe(false);
    expect(issues(result)[0].message).toMatch(message);
  });
});

describe('occurrenceRangeSchema', () => {
  it('parses a range', () => {
    expect(
      occurrenceRangeSchema.parse({
        from: '2026-12-01T00:00:00-07:00',
        to: '2027-01-01T00:00:00-07:00',
        entityRef: 'Component:orders',
      }),
    ).toEqual({
      from: new Date('2026-12-01T07:00:00Z'),
      to: new Date('2027-01-01T07:00:00Z'),
      entityRef: 'component:default/orders',
    });
  });

  it.each([
    [
      { from: '2026-12-02T00:00:00Z', to: '2026-12-01T00:00:00Z' },
      /after from/,
    ],
    [{ from: '2026-01-01T00:00:00Z', to: '2027-03-01T00:00:00Z' }, /400 days/],
    [{ from: '2026-12-01', to: '2026-12-31T00:00:00Z' }, /.+/],
  ])('rejects %p', (input, message) => {
    const result = occurrenceRangeSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(issues(result)[0].message).toMatch(message);
  });
});
