import {
  AuditorService,
  BackstageCredentials,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  BasicPermission,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import {
  CalendarEvent,
  calendarEventCreatePermission,
  calendarEventDeletePermission,
  calendarEventReadPermission,
  calendarEventUpdatePermission,
  eventInputSchema,
  occurrenceExceptionInputSchema,
  occurrenceRangeSchema,
} from '@beverts312/backstage-plugin-calendar-common';
import express from 'express';
import { z } from 'zod';
import { CalendarStore } from './database/CalendarStore';
import { expandOccurrences, isSeriesOccurrence } from './recurrence';
import { createOpenApiRouter } from './schema/openapi';

export interface RouterOptions {
  store: CalendarStore;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  auditor: AuditorService;
  /**
   * The category IDs in `calendar.categories`. When undefined, events may
   * have any category.
   */
  categories?: string[];
}

/** Turns a failed zod parse into an InputError naming each bad field. */
function parseOrThrow<T>(schema: z.ZodType<T, unknown>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues
      .map(issue =>
        issue.path.length > 0
          ? `${issue.path.join('.')}: ${issue.message}`
          : issue.message,
      )
      .join('; ');
    throw new InputError(`Invalid request: ${details}`);
  }
  return result.data;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { store, httpAuth, permissions, auditor } = options;
  const eventInput = eventInputSchema({ categories: options.categories });
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  /** Allows a permission, or throws. */
  async function authorize(
    credentials: BackstageCredentials,
    permission: BasicPermission,
  ) {
    const [decision] = await permissions.authorize([{ permission }], {
      credentials,
    });
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(
        `You are not allowed to ${permission.attributes.action} calendar events`,
      );
    }
  }

  async function existingEvent(id: string): Promise<CalendarEvent> {
    const event = await store.getEvent(id.toLowerCase());
    if (!event) {
      throw new NotFoundError(`Event '${id}' not found`);
    }
    return event;
  }

  /** Runs a write, recording an audit event for it. */
  async function audited<T>(
    req: express.Request,
    eventId: string,
    meta: Record<string, string>,
    fn: () => Promise<T>,
  ): Promise<T> {
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request: req,
      meta,
    });
    try {
      const result = await fn();
      const id = (result as { id?: string } | undefined)?.id;
      await event.success(id ? { meta: { eventId: id } } : undefined);
      return result;
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/occurrences', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    await authorize(credentials, calendarEventReadPermission);
    const range = parseOrThrow(occurrenceRangeSchema, req.query);
    const events = await store.listEventsInRange(range);
    res.json({ items: expandOccurrences(events, range.from, range.to) });
  });

  router.post('/events', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    await authorize(credentials, calendarEventCreatePermission);
    const input = parseOrThrow(eventInput, req.body);
    const event = await audited(req, 'event-create', {}, () =>
      store.createEvent(input, credentials.principal.userEntityRef),
    );
    res.status(201).json(event);
  });

  router.get('/events/:eventId', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    await authorize(credentials, calendarEventReadPermission);
    res.json(await existingEvent(req.params.eventId));
  });

  router.put('/events/:eventId', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    await authorize(credentials, calendarEventUpdatePermission);
    const current = await existingEvent(req.params.eventId);
    const input = parseOrThrow(eventInput, req.body);
    const event = await audited(
      req,
      'event-update',
      { eventId: current.id },
      async () =>
        (await store.updateEvent(
          current.id,
          input,
          credentials.principal.userEntityRef,
        )) ??
        Promise.reject(new NotFoundError(`Event '${current.id}' not found`)),
    );
    res.json(event);
  });

  router.delete('/events/:eventId', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    await authorize(credentials, calendarEventDeletePermission);
    const current = await existingEvent(req.params.eventId);
    await audited(req, 'event-delete', { eventId: current.id }, async () => {
      if (
        !(await store.deleteEvent(
          current.id,
          credentials.principal.userEntityRef,
        ))
      ) {
        throw new NotFoundError(`Event '${current.id}' not found`);
      }
    });
    res.status(204).end();
  });

  router.put('/events/:eventId/occurrences', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    await authorize(credentials, calendarEventUpdatePermission);
    const current = await existingEvent(req.params.eventId);
    if (!current.rrule) {
      throw new InputError(
        'Only occurrences of a recurring event can be changed on their own; update the event instead',
      );
    }
    const exception = parseOrThrow(
      occurrenceExceptionInputSchema(current.allDay),
      req.body,
    );
    if (!isSeriesOccurrence(current, exception.originalStart)) {
      throw new InputError(
        `The event has no occurrence starting at ${exception.originalStart}`,
      );
    }
    const event = await audited(
      req,
      'occurrence-update',
      { eventId: current.id, originalStart: exception.originalStart },
      async () =>
        (await store.putException(
          current.id,
          exception,
          credentials.principal.userEntityRef,
        )) ??
        Promise.reject(new NotFoundError(`Event '${current.id}' not found`)),
    );
    res.json(event);
  });

  router.delete('/events/:eventId/occurrences', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    await authorize(credentials, calendarEventUpdatePermission);
    const current = await existingEvent(req.params.eventId);
    // Changes are stored under the occurrence's normalised start.
    const { originalStart } = parseOrThrow(
      occurrenceExceptionInputSchema(current.allDay),
      { originalStart: req.query.originalStart, cancelled: true },
    );
    if (!current.exceptions.some(e => e.originalStart === originalStart)) {
      throw new NotFoundError(
        `The occurrence starting at ${originalStart} has no changes`,
      );
    }
    const event = await audited(
      req,
      'occurrence-restore',
      { eventId: current.id, originalStart },
      async () =>
        (await store.deleteException(
          current.id,
          originalStart,
          credentials.principal.userEntityRef,
        )) ??
        Promise.reject(new NotFoundError(`Event '${current.id}' not found`)),
    );
    res.json(event);
  });

  return router;
}
