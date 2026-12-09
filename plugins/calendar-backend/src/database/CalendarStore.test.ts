import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import {
  ParsedEventInput,
  eventInputSchema,
} from '@beverts312/backstage-plugin-calendar-common';
import { DatabaseCalendarStore } from './CalendarStore';
import { applyDatabaseMigrations } from './migrations';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const BOB = 'user:default/bob';

function input(overrides: Record<string, unknown> = {}): ParsedEventInput {
  return eventInputSchema().parse({
    title: 'Standup',
    start: '2026-10-26T09:00:00-06:00',
    end: '2026-10-26T09:15:00-06:00',
    timeZone: 'America/Denver',
    ...overrides,
  });
}

describe('DatabaseCalendarStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  async function createStore(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    await applyDatabaseMigrations(knex);
    return { knex, store: await DatabaseCalendarStore.create({ knex }) };
  }

  it.each(databases.eachSupportedId())(
    'creates, reads, updates and deletes events, %p',
    async databaseId => {
      const { store } = await createStore(databaseId);

      const created = await store.createEvent(
        input({
          category: 'all-hands',
          ownerRef: 'group:people-ops',
          entityRefs: ['system:shop', 'component:orders'],
          url: 'https://meet.example.com/standup',
        }),
        ALICE,
      );
      expect(created).toEqual({
        id: expect.any(String),
        title: 'Standup',
        description: '',
        allDay: false,
        start: '2026-10-26T15:00:00.000Z',
        end: '2026-10-26T15:15:00.000Z',
        timeZone: 'America/Denver',
        rrule: null,
        location: null,
        url: 'https://meet.example.com/standup',
        category: 'all-hands',
        ownerRef: 'group:default/people-ops',
        entityRefs: ['system:default/shop', 'component:default/orders'],
        exceptions: [],
        createdBy: ALICE,
        updatedBy: ALICE,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      await expect(store.getEvent(created.id)).resolves.toEqual(created);

      const updated = await store.updateEvent(
        created.id,
        input({ title: 'Daily standup', entityRefs: ['component:orders'] }),
        BOB,
      );
      expect(updated).toMatchObject({
        title: 'Daily standup',
        category: null,
        entityRefs: ['component:default/orders'],
        createdBy: ALICE,
        updatedBy: BOB,
      });

      await expect(store.deleteEvent(created.id, BOB)).resolves.toBe(true);
      await expect(store.getEvent(created.id)).resolves.toBeUndefined();
      await expect(store.deleteEvent(created.id, BOB)).resolves.toBe(false);
      await expect(
        store.updateEvent(created.id, input(), BOB),
      ).resolves.toBeUndefined();
    },
  );

  it.each(databases.eachSupportedId())(
    'finds events that may overlap a range, %p',
    async databaseId => {
      const { store } = await createStore(databaseId);
      const oneOff = await store.createEvent(
        input({ title: 'One-off' }),
        ALICE,
      );
      const weekly = await store.createEvent(
        input({ title: 'Weekly', rrule: 'FREQ=WEEKLY' }),
        ALICE,
      );
      const finished = await store.createEvent(
        input({ title: 'Finished', rrule: 'FREQ=WEEKLY;COUNT=2' }),
        ALICE,
      );
      const holiday = await store.createEvent(
        input({
          title: 'Holiday',
          allDay: true,
          start: '2026-12-24',
          end: '2026-12-26',
          category: 'holiday',
          entityRefs: ['group:everyone'],
        }),
        ALICE,
      );
      const titles = async (from: string, to: string, extra = {}) =>
        (
          await store.listEventsInRange({
            from: new Date(from),
            to: new Date(to),
            ...extra,
          })
        )
          .map(e => e.title)
          .sort();

      expect(
        await titles('2026-10-26T00:00:00Z', '2026-10-27T00:00:00Z'),
      ).toEqual(['Finished', 'One-off', 'Weekly']);
      expect(
        await titles('2026-12-20T00:00:00Z', '2026-12-31T00:00:00Z'),
      ).toEqual(['Holiday', 'Weekly']);
      expect(
        await titles('2026-12-01T00:00:00Z', '2027-01-01T00:00:00Z', {
          category: 'holiday',
        }),
      ).toEqual(['Holiday']);
      expect(
        await titles('2026-01-01T00:00:00Z', '2027-12-31T00:00:00Z', {
          entityRef: 'group:default/everyone',
        }),
      ).toEqual(['Holiday']);
      expect(
        await titles('2026-01-01T00:00:00Z', '2026-10-01T00:00:00Z'),
      ).toEqual([]);

      await store.deleteEvent(weekly.id, ALICE);
      expect(
        await titles('2026-12-20T00:00:00Z', '2026-12-31T00:00:00Z'),
      ).toEqual(['Holiday']);
      expect([oneOff, finished, holiday].every(e => e.id)).toBe(true);
    },
  );

  it.each(databases.eachSupportedId())(
    'changes and restores single occurrences, %p',
    async databaseId => {
      const { store } = await createStore(databaseId);
      const event = await store.createEvent(
        input({ rrule: 'FREQ=WEEKLY;COUNT=2' }),
        ALICE,
      );

      const moved = await store.putException(
        event.id,
        {
          originalStart: '2026-11-02T16:00:00.000Z',
          cancelled: false,
          overrides: {
            start: '2027-02-01T16:00:00.000Z',
            end: '2027-02-01T16:15:00.000Z',
          },
        },
        BOB,
      );
      expect(moved?.exceptions).toEqual([
        {
          originalStart: '2026-11-02T16:00:00.000Z',
          cancelled: false,
          overrides: {
            start: '2027-02-01T16:00:00.000Z',
            end: '2027-02-01T16:15:00.000Z',
          },
        },
      ]);
      expect(moved?.updatedBy).toBe(BOB);
      // The moved occurrence widens the event's range.
      await expect(
        store.listEventsInRange({
          from: new Date('2027-02-01T00:00:00Z'),
          to: new Date('2027-02-02T00:00:00Z'),
        }),
      ).resolves.toHaveLength(1);

      const cancelled = await store.putException(
        event.id,
        {
          originalStart: '2026-11-02T16:00:00.000Z',
          cancelled: true,
          overrides: null,
        },
        BOB,
      );
      expect(cancelled?.exceptions).toEqual([
        {
          originalStart: '2026-11-02T16:00:00.000Z',
          cancelled: true,
          overrides: null,
        },
      ]);

      const restored = await store.deleteException(
        event.id,
        '2026-11-02T16:00:00.000Z',
        BOB,
      );
      expect(restored?.exceptions).toEqual([]);
      await expect(
        store.listEventsInRange({
          from: new Date('2027-02-01T00:00:00Z'),
          to: new Date('2027-02-02T00:00:00Z'),
        }),
      ).resolves.toHaveLength(0);
    },
  );

  it.each(databases.eachSupportedId())(
    'drops changes to occurrences the updated series no longer has, %p',
    async databaseId => {
      const { store } = await createStore(databaseId);
      const event = await store.createEvent(
        input({ rrule: 'FREQ=WEEKLY' }),
        ALICE,
      );
      for (const originalStart of [
        '2026-11-02T16:00:00.000Z',
        '2026-11-09T16:00:00.000Z',
      ]) {
        await store.putException(
          event.id,
          { originalStart, cancelled: true, overrides: null },
          ALICE,
        );
      }

      const biweekly = await store.updateEvent(
        event.id,
        input({ rrule: 'FREQ=WEEKLY;INTERVAL=2' }),
        ALICE,
      );
      expect(biweekly?.exceptions.map(e => e.originalStart)).toEqual([
        '2026-11-09T16:00:00.000Z',
      ]);

      const oneOff = await store.updateEvent(event.id, input(), ALICE);
      expect(oneOff?.exceptions).toEqual([]);
    },
  );

  it.each(databases.eachSupportedId())(
    'returns undefined for occurrence changes to a missing event, %p',
    async databaseId => {
      const { store } = await createStore(databaseId);
      await expect(
        store.putException(
          '00000000-0000-4000-8000-000000000000',
          {
            originalStart: '2026-11-02T16:00:00.000Z',
            cancelled: true,
            overrides: null,
          },
          ALICE,
        ),
      ).resolves.toBeUndefined();
    },
  );
});
