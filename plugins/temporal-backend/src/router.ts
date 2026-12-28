import {
  AuditorService,
  BackstageCredentials,
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
  toError,
} from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  temporalNamespaceReadPermission,
  temporalScheduleControlPermission,
  temporalScheduleReadPermission,
  temporalWorkflowPayloadReadPermission,
  temporalWorkflowReadPermission,
} from '@beverts312/backstage-plugin-temporal-common';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { JsonObject } from '@backstage/types';
import express from 'express';
import { createOpenApiRouter } from './schema/openapi';
import { ScheduleAction, ScheduleRef, Schedules } from './Schedules';
import { TemporalRequests } from './TemporalRequests';
import { WorkflowRuns } from './WorkflowRuns';

export interface RouterOptions {
  auditor: AuditorService;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  permissions: PermissionsService;
  temporal: TemporalClientService;
}

type AnyRequest = express.Request<any, any, any, any, any>;

/** The note that Temporal keeps with a schedule, with who did it. */
function toNote(
  type: 'pause' | 'unpause',
  user: string,
  note?: string,
): string {
  const done = type === 'pause' ? 'Paused' : 'Unpaused';
  return `${done} by ${user} in Backstage${note ? `: ${note}` : ''}`;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { auditor, httpAuth, logger, permissions, temporal } = options;
  const requests = new TemporalRequests(temporal, logger);
  const runs = new WorkflowRuns(requests, temporal);
  const schedules = new Schedules(requests, temporal);
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  async function check(
    credentials: BackstageCredentials,
    permission: BasicPermission,
  ): Promise<void> {
    const [{ result }] = await permissions.authorize([{ permission }], {
      credentials,
    });
    if (result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(`Not allowed: ${permission.name}`);
    }
  }

  async function authorize(
    req: AnyRequest,
    permission: BasicPermission,
  ): Promise<void> {
    await check(await httpAuth.credentials(req), permission);
  }

  /**
   * Does something that is audited, also if the user may not do it. Only for
   * users: permission checks always allow other services.
   */
  async function audited<T>(
    req: AnyRequest,
    action: {
      eventId: string;
      meta: JsonObject;
      permission: BasicPermission;
    },
    run: (user: string) => Promise<T>,
  ): Promise<T> {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const event = await auditor.createEvent({
      eventId: action.eventId,
      severityLevel: 'medium',
      request: req,
      meta: action.meta,
    });
    try {
      await check(credentials, action.permission);
      const result = await run(credentials.principal.userEntityRef);
      await event.success();
      return result;
    } catch (e) {
      await event.fail({ error: toError(e) });
      throw e;
    }
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/namespaces', async (req, res) => {
    await authorize(req, temporalNamespaceReadPermission);
    const { connections, namespaces } = await temporal.listNamespaces();
    res.json({ connections, items: namespaces });
  });

  router.get('/namespaces/:namespace', async (req, res) => {
    await authorize(req, temporalNamespaceReadPermission);
    // Refuses a namespace that isn't configured, as getClient does.
    const namespace = await temporal.getNamespace(req.params.namespace);
    if (namespace.error === 'not-found') {
      throw new NotFoundError(
        `Temporal '${namespace.connection}' has no namespace '${namespace.name}'`,
      );
    }
    if (namespace.error) {
      throw new ServiceUnavailableError(
        `Temporal '${namespace.connection}' is unavailable`,
      );
    }
    res.json(namespace);
  });

  router.get('/namespaces/:namespace/workflows', async (req, res) => {
    await authorize(req, temporalWorkflowReadPermission);
    res.json(await runs.list(req.params.namespace, req.query));
  });

  router.get(
    '/namespaces/:namespace/workflows/:workflowId/runs/:runId',
    async (req, res) => {
      await authorize(req, temporalWorkflowReadPermission);
      res.json(await runs.get(req.params));
    },
  );

  router.get(
    '/namespaces/:namespace/workflows/:workflowId/runs/:runId/payloads',
    async (req, res) => {
      const payloads = await audited(
        req,
        {
          eventId: 'workflow-payload-read',
          meta: { ...req.params },
          permission: temporalWorkflowPayloadReadPermission,
        },
        () => runs.getPayloads(req.params),
      );
      res.set('Cache-Control', 'no-store').json(payloads);
    },
  );

  router.get('/namespaces/:namespace/schedules', async (req, res) => {
    await authorize(req, temporalScheduleReadPermission);
    res.json(await schedules.list(req.params.namespace, req.query));
  });

  router.get(
    '/namespaces/:namespace/schedules/:scheduleId',
    async (req, res) => {
      await authorize(req, temporalScheduleReadPermission);
      res.json(await schedules.get(req.params));
    },
  );

  router.get(
    '/namespaces/:namespace/schedules/:scheduleId/payloads',
    async (req, res) => {
      const payloads = await audited(
        req,
        {
          eventId: 'schedule-payload-read',
          meta: { ...req.params },
          permission: temporalWorkflowPayloadReadPermission,
        },
        () => schedules.getPayloads(req.params),
      );
      res.set('Cache-Control', 'no-store').json(payloads);
    },
  );

  async function control(
    req: AnyRequest,
    ref: ScheduleRef,
    type: ScheduleAction['type'],
    note?: string,
  ): Promise<void> {
    await audited(
      req,
      {
        eventId: `schedule-${type}`,
        meta: { ...ref, ...(note ? { note } : {}) },
        permission: temporalScheduleControlPermission,
      },
      user =>
        schedules.control(
          ref,
          type === 'trigger'
            ? { type }
            : { type, note: toNote(type, user, note) },
        ),
    );
  }

  router.post(
    '/namespaces/:namespace/schedules/:scheduleId/pause',
    async (req, res) => {
      await control(req, req.params, 'pause', req.body.note);
      res.status(204).end();
    },
  );

  router.post(
    '/namespaces/:namespace/schedules/:scheduleId/unpause',
    async (req, res) => {
      await control(req, req.params, 'unpause', req.body.note);
      res.status(204).end();
    },
  );

  router.post(
    '/namespaces/:namespace/schedules/:scheduleId/trigger',
    async (req, res) => {
      await control(req, req.params, 'trigger');
      res.status(204).end();
    },
  );

  return router;
}
