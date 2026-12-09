import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import request from 'supertest';
import { calendarPlugin } from './plugin';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const ALICE_AUTH = mockCredentials.user.header(ALICE);
const SERVICE_AUTH = mockCredentials.service.header();

const standup = {
  title: 'Standup',
  start: '2026-10-26T09:00:00-06:00',
  end: '2026-10-26T09:15:00-06:00',
  timeZone: 'America/Denver',
  rrule: 'FREQ=WEEKLY;BYDAY=MO',
};

async function startBackend(
  options: {
    allow?: (permissionName: string) => boolean;
    categories?: Array<{ id: string; label: string }>;
  } = {},
) {
  const allow = options.allow ?? (() => true);
  const events: Array<{ eventId: string; outcome: string; meta?: object }> = [];
  const auditor = mockServices.auditor.mock({
    createEvent: jest.fn(async ({ eventId, meta }) => ({
      success: async (opts?: { meta?: object }) => {
        events.push({
          eventId,
          outcome: 'success',
          meta: { ...meta, ...opts?.meta },
        });
      },
      fail: async () => {
        events.push({ eventId, outcome: 'fail', meta });
      },
    })),
  });
  const permissions = mockServices.permissions.mock({
    authorize: jest.fn(async (requests: AuthorizePermissionRequest[]) =>
      requests.map(r => ({
        result: allow(r.permission.name)
          ? AuthorizeResult.ALLOW
          : AuthorizeResult.DENY,
      })),
    ) as any,
  });
  const { server } = await startTestBackend({
    features: [
      calendarPlugin,
      auditor.factory,
      permissions.factory,
      mockServices.rootConfig.factory({
        data: options.categories
          ? { calendar: { categories: options.categories } }
          : {},
      }),
    ],
  });

  async function createEvent(body: object = standup) {
    const res = await request(server)
      .post('/api/calendar/events')
      .set('Authorization', ALICE_AUTH)
      .send(body)
      .expect(201);
    return res.body;
  }

  return { server, events, createEvent };
}

describe('router', () => {
  it('serves an unauthenticated health check', async () => {
    const { server } = await startBackend();
    await request(server)
      .get('/api/calendar/health')
      .expect(200, { status: 'ok' });
  });

  describe('events', () => {
    it('creates, reads, updates and deletes an event, and audits writes', async () => {
      const { server, events, createEvent } = await startBackend();

      const created = await createEvent({
        ...standup,
        entityRefs: ['component:orders'],
      });
      expect(created).toMatchObject({
        title: 'Standup',
        start: '2026-10-26T15:00:00.000Z',
        rrule: 'FREQ=WEEKLY;BYDAY=MO',
        entityRefs: ['component:default/orders'],
        createdBy: ALICE,
      });

      await request(server)
        .get(`/api/calendar/events/${created.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(200, created);

      const updated = await request(server)
        .put(`/api/calendar/events/${created.id}`)
        .set('Authorization', ALICE_AUTH)
        .send({ ...standup, title: 'Daily standup', rrule: 'FREQ=DAILY' })
        .expect(200);
      expect(updated.body).toMatchObject({
        title: 'Daily standup',
        rrule: 'FREQ=DAILY',
      });

      await request(server)
        .delete(`/api/calendar/events/${created.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(204);
      await request(server)
        .get(`/api/calendar/events/${created.id}`)
        .set('Authorization', ALICE_AUTH)
        .expect(404);

      expect(events).toEqual([
        {
          eventId: 'event-create',
          outcome: 'success',
          meta: { eventId: created.id },
        },
        {
          eventId: 'event-update',
          outcome: 'success',
          meta: { eventId: created.id },
        },
        {
          eventId: 'event-delete',
          outcome: 'success',
          meta: { eventId: created.id },
        },
      ]);
    });

    it('rejects invalid events', async () => {
      const { server } = await startBackend();
      const res = await request(server)
        .post('/api/calendar/events')
        .set('Authorization', ALICE_AUTH)
        .send({ ...standup, timeZone: 'Mountain Time', rrule: 'FREQ=HOURLY' })
        .expect(400);
      expect(res.body.error.message).toMatch(/timeZone: Must be an IANA/);
      expect(res.body.error.message).toMatch(/rrule: .*DAILY/);
    });

    it('rejects fields the API does not know', async () => {
      const { server } = await startBackend();
      await request(server)
        .post('/api/calendar/events')
        .set('Authorization', ALICE_AUTH)
        .send({ ...standup, colour: 'red' })
        .expect(400);
    });

    it('checks categories against calendar.categories', async () => {
      const { server, createEvent } = await startBackend({
        categories: [{ id: 'holiday', label: 'Holiday' }],
      });
      await createEvent({ ...standup, category: 'holiday' });
      const res = await request(server)
        .post('/api/calendar/events')
        .set('Authorization', ALICE_AUTH)
        .send({ ...standup, category: 'party' })
        .expect(400);
      expect(res.body.error.message).toMatch(/holiday/);
    });

    it('requires a user to write', async () => {
      const { server } = await startBackend();
      await request(server)
        .post('/api/calendar/events')
        .set('Authorization', SERVICE_AUTH)
        .send(standup)
        .expect(403);
    });

    it.each([
      ['calendar.event.create', 'post', '/api/calendar/events'],
      ['calendar.event.update', 'put', '/api/calendar/events/:id'],
      ['calendar.event.delete', 'delete', '/api/calendar/events/:id'],
      ['calendar.event.read', 'get', '/api/calendar/events/:id'],
    ] as const)(
      'refuses %s when it is denied',
      async (permission, method, path) => {
        let denied = false;
        const { server, createEvent } = await startBackend({
          allow: name => !(denied && name === permission),
        });
        const { id } = await createEvent();
        denied = true;
        const res = await request(server)
          [method](path.replace(':id', id))
          .set('Authorization', ALICE_AUTH)
          .send(standup)
          .expect(403);
        expect(res.body.error.name).toBe('NotAllowedError');
      },
    );

    it('answers 404 for a missing event', async () => {
      const { server } = await startBackend();
      await request(server)
        .put('/api/calendar/events/00000000-0000-4000-8000-000000000000')
        .set('Authorization', ALICE_AUTH)
        .send(standup)
        .expect(404);
    });
  });

  describe('GET /occurrences', () => {
    it('lists occurrences in a range', async () => {
      const { server, createEvent } = await startBackend();
      const { id } = await createEvent();
      await createEvent({
        title: 'Winter break',
        allDay: true,
        start: '2026-12-24',
        end: '2026-12-27',
        timeZone: 'America/Denver',
        category: 'holiday',
      });

      const res = await request(server)
        .get('/api/calendar/occurrences')
        .query({
          from: '2026-12-20T00:00:00-07:00',
          to: '2027-01-01T00:00:00-07:00',
        })
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(res.body.items.map((o: any) => [o.title, o.start])).toEqual([
        ['Standup', '2026-12-21T16:00:00.000Z'],
        ['Winter break', '2026-12-24'],
        ['Standup', '2026-12-28T16:00:00.000Z'],
      ]);
      expect(res.body.items[0]).toMatchObject({ eventId: id, recurring: true });

      const holidays = await request(server)
        .get('/api/calendar/occurrences')
        .query({
          from: '2026-12-20T00:00:00-07:00',
          to: '2027-01-01T00:00:00-07:00',
          category: 'holiday',
        })
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(holidays.body.items.map((o: any) => o.title)).toEqual([
        'Winter break',
      ]);
    });

    it('rejects a bad range', async () => {
      const { server } = await startBackend();
      const res = await request(server)
        .get('/api/calendar/occurrences')
        .query({ from: '2026-01-01T00:00:00Z', to: '2027-06-01T00:00:00Z' })
        .set('Authorization', ALICE_AUTH)
        .expect(400);
      expect(res.body.error.message).toMatch(/400 days/);
    });

    it('requires calendar.event.read', async () => {
      const { server } = await startBackend({
        allow: name => name !== 'calendar.event.read',
      });
      await request(server)
        .get('/api/calendar/occurrences')
        .query({ from: '2026-12-01T00:00:00Z', to: '2027-01-01T00:00:00Z' })
        .set('Authorization', ALICE_AUTH)
        .expect(403);
    });
  });

  describe('occurrences of a recurring event', () => {
    const list = (server: any) =>
      request(server)
        .get('/api/calendar/occurrences')
        .query({ from: '2026-10-26T00:00:00Z', to: '2026-11-10T00:00:00Z' })
        .set('Authorization', ALICE_AUTH)
        .expect(200)
        .then(res =>
          res.body.items.map((o: any) => [o.originalStart, o.start, o.title]),
        );

    it('cancels, moves and restores an occurrence', async () => {
      const { server, events, createEvent } = await startBackend();
      const { id } = await createEvent();

      await request(server)
        .put(`/api/calendar/events/${id}/occurrences`)
        .set('Authorization', ALICE_AUTH)
        .send({ originalStart: '2026-11-02T09:00:00-07:00', cancelled: true })
        .expect(200);
      expect(await list(server)).toEqual([
        ['2026-10-26T15:00:00.000Z', '2026-10-26T15:00:00.000Z', 'Standup'],
        ['2026-11-09T16:00:00.000Z', '2026-11-09T16:00:00.000Z', 'Standup'],
      ]);

      const moved = await request(server)
        .put(`/api/calendar/events/${id}/occurrences`)
        .set('Authorization', ALICE_AUTH)
        .send({
          originalStart: '2026-11-02T16:00:00Z',
          overrides: {
            title: 'Standup (Tuesday)',
            start: '2026-11-03T09:00:00-07:00',
            end: '2026-11-03T09:15:00-07:00',
          },
        })
        .expect(200);
      expect(moved.body.exceptions).toHaveLength(1);
      expect((await list(server))[1]).toEqual([
        '2026-11-02T16:00:00.000Z',
        '2026-11-03T16:00:00.000Z',
        'Standup (Tuesday)',
      ]);

      await request(server)
        .delete(`/api/calendar/events/${id}/occurrences`)
        .query({ originalStart: '2026-11-02T16:00:00Z' })
        .set('Authorization', ALICE_AUTH)
        .expect(200);
      expect(await list(server)).toHaveLength(3);

      expect(events.map(e => e.eventId)).toEqual([
        'event-create',
        'occurrence-update',
        'occurrence-update',
        'occurrence-restore',
      ]);
    });

    it('rejects a time that is not an occurrence', async () => {
      const { server, createEvent } = await startBackend();
      const { id } = await createEvent();
      const res = await request(server)
        .put(`/api/calendar/events/${id}/occurrences`)
        .set('Authorization', ALICE_AUTH)
        .send({ originalStart: '2026-11-03T16:00:00Z', cancelled: true })
        .expect(400);
      expect(res.body.error.message).toMatch(/no occurrence/);
    });

    it('rejects changes to an occurrence of a one-off event', async () => {
      const { server, createEvent } = await startBackend();
      const { id } = await createEvent({ ...standup, rrule: null });
      await request(server)
        .put(`/api/calendar/events/${id}/occurrences`)
        .set('Authorization', ALICE_AUTH)
        .send({ originalStart: '2026-10-26T15:00:00Z', cancelled: true })
        .expect(400);
    });

    it('answers 404 when restoring an occurrence without changes', async () => {
      const { server, createEvent } = await startBackend();
      const { id } = await createEvent();
      await request(server)
        .delete(`/api/calendar/events/${id}/occurrences`)
        .query({ originalStart: '2026-11-02T16:00:00Z' })
        .set('Authorization', ALICE_AUTH)
        .expect(404);
    });

    it('requires calendar.event.update', async () => {
      let denied = false;
      const { server, createEvent } = await startBackend({
        allow: name => !(denied && name === 'calendar.event.update'),
      });
      const { id } = await createEvent();
      denied = true;
      await request(server)
        .put(`/api/calendar/events/${id}/occurrences`)
        .set('Authorization', ALICE_AUTH)
        .send({ originalStart: '2026-11-02T16:00:00Z', cancelled: true })
        .expect(403);
    });
  });
});
