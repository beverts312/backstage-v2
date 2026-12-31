import {
  AuditorService,
  AuthService,
  BackstageCredentials,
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
  TemporalNamespace,
  TemporalNamespaceList,
  temporalNamespaceReadPermission,
  temporalScheduleControlPermission,
  TemporalScheduleDetail,
  TemporalScheduleList,
  TemporalSchedulePayloads,
  temporalScheduleReadPermission,
  temporalWorkflowPayloadReadPermission,
  temporalWorkflowReadPermission,
  TemporalWorkflowRunDetail,
  TemporalWorkflowRunList,
  TemporalWorkflowRunPayloads,
} from '@beverts312/backstage-plugin-temporal-common';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { ScheduleAction, ScheduleRef, Schedules } from './Schedules';
import { TemporalRequests } from './TemporalRequests';
import { WorkflowRunRef, WorkflowRuns } from './WorkflowRuns';

type AuditorRequest = Parameters<AuditorService['createEvent']>[0]['request'];

/** The note that Temporal keeps with a schedule, with who did it. */
function toNote(
  type: 'pause' | 'unpause',
  user: string,
  note?: string,
): string {
  const done = type === 'pause' ? 'Paused' : 'Unpaused';
  return `${done} by ${user} in Backstage${note ? `: ${note}` : ''}`;
}

/**
 * What users may do with Temporal: the clusters with permission checks and an
 * audit trail. Everything that acts for a user goes through this.
 */
export class TemporalController {
  private readonly runs: WorkflowRuns;
  private readonly schedules: Schedules;

  constructor(
    private readonly options: {
      auditor: AuditorService;
      auth: AuthService;
      logger: LoggerService;
      permissions: PermissionsService;
      temporal: TemporalClientService;
    },
  ) {
    const { logger, temporal } = options;
    const requests = new TemporalRequests(temporal, logger);
    this.runs = new WorkflowRuns(requests, temporal);
    this.schedules = new Schedules(requests, temporal);
  }

  async listNamespaces(
    credentials: BackstageCredentials,
  ): Promise<TemporalNamespaceList> {
    await this.authorize(credentials, temporalNamespaceReadPermission);
    const { connections, namespaces } =
      await this.options.temporal.listNamespaces();
    return { connections, items: namespaces };
  }

  async getNamespace(
    credentials: BackstageCredentials,
    name: string,
  ): Promise<TemporalNamespace> {
    await this.authorize(credentials, temporalNamespaceReadPermission);
    // Refuses a namespace that isn't configured, as getClient does.
    const namespace = await this.options.temporal.getNamespace(name);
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
    return namespace;
  }

  async listWorkflowRuns(
    credentials: BackstageCredentials,
    namespace: string,
    options: Parameters<WorkflowRuns['list']>[1],
  ): Promise<TemporalWorkflowRunList> {
    await this.authorize(credentials, temporalWorkflowReadPermission);
    return this.runs.list(namespace, options);
  }

  async getWorkflowRun(
    credentials: BackstageCredentials,
    ref: WorkflowRunRef,
  ): Promise<TemporalWorkflowRunDetail> {
    await this.authorize(credentials, temporalWorkflowReadPermission);
    return this.runs.get(ref);
  }

  async getWorkflowRunPayloads(
    credentials: BackstageCredentials,
    ref: WorkflowRunRef,
    request?: AuditorRequest,
  ): Promise<TemporalWorkflowRunPayloads> {
    return this.audited(
      credentials,
      {
        eventId: 'workflow-payload-read',
        meta: { ...ref },
        permission: temporalWorkflowPayloadReadPermission,
        request,
      },
      () => this.runs.getPayloads(ref),
    );
  }

  async listSchedules(
    credentials: BackstageCredentials,
    namespace: string,
    options: Parameters<Schedules['list']>[1],
  ): Promise<TemporalScheduleList> {
    await this.authorize(credentials, temporalScheduleReadPermission);
    return this.schedules.list(namespace, options);
  }

  async getSchedule(
    credentials: BackstageCredentials,
    ref: ScheduleRef,
  ): Promise<TemporalScheduleDetail> {
    await this.authorize(credentials, temporalScheduleReadPermission);
    return this.schedules.get(ref);
  }

  async getSchedulePayloads(
    credentials: BackstageCredentials,
    ref: ScheduleRef,
    request?: AuditorRequest,
  ): Promise<TemporalSchedulePayloads> {
    return this.audited(
      credentials,
      {
        eventId: 'schedule-payload-read',
        meta: { ...ref },
        permission: temporalWorkflowPayloadReadPermission,
        request,
      },
      () => this.schedules.getPayloads(ref),
    );
  }

  async controlSchedule(
    credentials: BackstageCredentials,
    ref: ScheduleRef,
    action: { type: ScheduleAction['type']; note?: string },
    request?: AuditorRequest,
  ): Promise<void> {
    const { type, note } = action;
    await this.audited(
      credentials,
      {
        eventId: `schedule-${type}`,
        meta: { ...ref, ...(note ? { note } : {}) },
        permission: temporalScheduleControlPermission,
        request,
      },
      user =>
        this.schedules.control(
          ref,
          type === 'trigger'
            ? { type }
            : { type, note: toNote(type, user, note) },
        ),
    );
  }

  private async authorize(
    credentials: BackstageCredentials,
    permission: BasicPermission,
  ): Promise<void> {
    const [{ result }] = await this.options.permissions.authorize(
      [{ permission }],
      { credentials },
    );
    if (result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(`Not allowed: ${permission.name}`);
    }
  }

  /**
   * Does something that is audited, also if the user may not do it. Only for
   * users: permission checks always allow other services, such as static tokens.
   */
  private async audited<T>(
    credentials: BackstageCredentials,
    action: {
      eventId: string;
      meta: Record<string, string>;
      permission: BasicPermission;
      request?: AuditorRequest;
    },
    run: (user: string) => Promise<T>,
  ): Promise<T> {
    const { auditor, auth } = this.options;
    const { eventId, meta, permission, request } = action;
    const user = auth.isPrincipal(credentials, 'user')
      ? credentials.principal.userEntityRef
      : undefined;
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request,
      // Without a request, the event does not say who it was.
      meta: { ...meta, ...(!request && user ? { user } : {}) },
    });
    try {
      if (!user) {
        throw new NotAllowedError('Only users can do this');
      }
      await this.authorize(credentials, permission);
      const result = await run(user);
      await event.success();
      return result;
    } catch (e) {
      await event.fail({ error: toError(e) });
      throw e;
    }
  }
}
