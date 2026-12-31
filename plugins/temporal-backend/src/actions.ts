import { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import { TemporalController } from './TemporalController';

type SchemaOptions = Parameters<ActionsRegistryService['register']>[0];
type Zod = Parameters<SchemaOptions['schema']['input']>[0];

const READ_ONLY = { readOnly: true, destructive: false, idempotent: true };

const STATUSES = [
  'running',
  'completed',
  'failed',
  'canceled',
  'terminated',
  'continued-as-new',
  'timed-out',
  'paused',
] as const;

/**
 * Registers the actions that software templates and MCP clients can use. They
 * run as the user who started the template or signed in to the MCP client,
 * with the same permission checks and audit events as the API.
 *
 * What an action returns is only what its output schema has. Payloads can have
 * secrets in them, so no schema but that of `get-workflow-run-payloads` does.
 */
export function registerTemporalActions(options: {
  actionsRegistry: ActionsRegistryService;
  controller: TemporalController;
}) {
  const { actionsRegistry, controller } = options;

  actionsRegistry.register({
    name: 'list-namespaces',
    title: 'List Temporal namespaces',
    description:
      'Lists the Temporal namespaces that Backstage can show, and the clusters that they are on. The other Temporal actions need the name of one. A cluster that is down has an error, and so do its namespaces.',
    attributes: READ_ONLY,
    schema: {
      input: z => z.object({}),
      output: z =>
        z.object({
          connections: z
            .array(z.object({ name: z.string(), error: errorSchema(z) }))
            .describe('The clusters'),
          items: z.array(
            z.object({
              name: z.string(),
              connection: z.string().describe('The cluster it is on'),
              state: z.string().optional(),
              description: z.string().optional(),
              retentionSeconds: z
                .number()
                .optional()
                .describe('How long closed runs are kept'),
              uiUrl: z.string().optional().describe('In the Temporal UI'),
              error: errorSchema(z),
            }),
          ),
        }),
    },
    action: async ({ credentials }) => ({
      output: await controller.listNamespaces(credentials),
    }),
  });

  actionsRegistry.register({
    name: 'list-workflow-runs',
    title: 'List Temporal workflow runs',
    description:
      'Lists runs of Temporal workflows, the latest first. A run has to match every filter that is given. Use temporal:get-workflow-run to see why one failed or what it is waiting for.',
    attributes: READ_ONLY,
    schema: {
      input: z => {
        const text = () => z.string().min(1).max(1000).optional();
        return z.object({
          namespace: namespaceSchema(z),
          status: z
            .array(z.enum(STATUSES))
            .optional()
            .describe('Only runs with one of these statuses'),
          workflowType: text().describe('Only runs of this workflow type'),
          workflowId: text().describe(
            'Only runs whose workflow ID starts with this',
          ),
          taskQueue: text().describe('Only runs on this task queue'),
          scheduleId: text().describe('Only runs that this schedule started'),
          startedAfter: z
            .string()
            .optional()
            .describe(
              'Only runs that started at this time or later, such as 2026-12-01T00:00:00Z',
            ),
          startedBefore: z
            .string()
            .optional()
            .describe('Only runs that started before this time'),
          ...pageSchema(z),
        });
      },
      output: z =>
        z.object({
          items: z.array(z.object(runSchema(z))),
          nextCursor: nextCursorSchema(z),
        }),
    },
    action: async ({ input, credentials }) => {
      const { namespace, ...filter } = input;
      return {
        output: await controller.listWorkflowRuns(
          credentials,
          namespace,
          filter,
        ),
      };
    },
  });

  actionsRegistry.register({
    name: 'get-workflow-run',
    title: 'Get a Temporal workflow run',
    description:
      'Gets one run of a Temporal workflow: its status, who started it from Backstage, why it failed, and the activities that it is waiting for. It leaves out the input and result.',
    attributes: READ_ONLY,
    schema: {
      input: z => z.object(runRefSchema(z)),
      output: z =>
        z.object({
          ...runSchema(z),
          parent: z
            .object({ workflowId: z.string(), runId: z.string() })
            .optional()
            .describe('The run that started this one'),
          initiator: z
            .object({
              user: z.string().optional().describe('Entity ref of the user'),
              template: z
                .string()
                .optional()
                .describe('Entity ref of the software template'),
              taskId: z.string().optional().describe('The scaffolder task'),
            })
            .optional()
            .describe('Who started it, if that was from Backstage'),
          failure: failureSchema(z).describe(
            'Why it failed or was terminated: the error, then its causes',
          ),
          pendingActivities: z.array(
            z.object({
              activityId: z.string(),
              activityType: z.string(),
              state: z.string(),
              attempt: z.number(),
              maximumAttempts: z
                .number()
                .optional()
                .describe('Missing if there is no limit'),
              lastStartedTime: z.string().optional(),
              lastHeartbeatTime: z.string().optional(),
              nextAttemptTime: z.string().optional(),
              lastFailure: failureSchema(z).describe(
                'Why the last attempt failed: the error, then its causes',
              ),
            }),
          ),
          uiUrl: z.string().optional().describe('In the Temporal UI'),
        }),
    },
    action: async ({ input, credentials }) => ({
      output: await controller.getWorkflowRun(credentials, input),
    }),
  });

  actionsRegistry.register({
    name: 'get-workflow-run-payloads',
    title: 'Get the input and result of a Temporal workflow run',
    description:
      'Gets the input, result and custom memo of one run of a Temporal workflow. These can have secrets in them, so only use it if the user asks for them, and use temporal:get-workflow-run for everything else. Every use is recorded in the audit log.',
    attributes: READ_ONLY,
    schema: {
      input: z => z.object(runRefSchema(z)),
      output: z =>
        z.object({
          input: z
            .array(payloadSchema(z))
            .describe('The arguments that the run started with'),
          result: z
            .array(payloadSchema(z))
            .optional()
            .describe('Only for a completed run. Empty if it returned nothing'),
          memo: z.record(payloadSchema(z)),
        }),
    },
    action: async ({ input, credentials }) => ({
      output: await controller.getWorkflowRunPayloads(credentials, input),
    }),
  });

  actionsRegistry.register({
    name: 'list-schedules',
    title: 'List Temporal schedules',
    description:
      'Lists the schedules that start Temporal workflows, with when they run next and how their latest runs went. A change can take a few seconds to show here; temporal:get-schedule is up to date.',
    attributes: READ_ONLY,
    schema: {
      input: z => z.object({ namespace: namespaceSchema(z), ...pageSchema(z) }),
      output: z =>
        z.object({
          items: z.array(z.object(scheduleSchema(z))),
          nextCursor: nextCursorSchema(z),
        }),
    },
    action: async ({ input, credentials }) => {
      const { namespace, ...page } = input;
      return {
        output: await controller.listSchedules(credentials, namespace, page),
      };
    },
  });

  actionsRegistry.register({
    name: 'get-schedule',
    title: 'Get a Temporal schedule',
    description:
      'Gets one schedule that starts a Temporal workflow: when it runs, what happens if a run is still active, and its active and latest runs. It leaves out the arguments of the workflow.',
    attributes: READ_ONLY,
    schema: {
      input: z =>
        z.object({
          namespace: namespaceSchema(z),
          scheduleId: z.string().min(1),
        }),
      output: z =>
        z.object({
          ...scheduleSchema(z),
          taskQueue: z.string().optional(),
          workflowId: z
            .string()
            .optional()
            .describe('What the workflow IDs of its runs start with'),
          overlapPolicy: z
            .string()
            .describe('What happens if a run is still active at the next one'),
          pauseOnFailure: z.boolean(),
          runCount: z.number(),
          remainingRuns: z
            .number()
            .optional()
            .describe('Missing if there is no limit'),
          activeRuns: z
            .array(z.object({ workflowId: z.string(), runId: z.string() }))
            .describe('Always empty with the overlap policy allow-all'),
          createTime: z.string().optional(),
          updateTime: z.string().optional(),
          uiUrl: z.string().optional().describe('In the Temporal UI'),
        }),
    },
    action: async ({ input, credentials }) => ({
      output: await controller.getSchedule(credentials, input),
    }),
  });
}

function errorSchema(z: Zod) {
  return z.enum(['not-found', 'unavailable']).optional();
}

function namespaceSchema(z: Zod) {
  return z
    .string()
    .min(1)
    .describe('The name of a namespace, from temporal:list-namespaces');
}

function pageSchema(z: Zod) {
  return {
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('The most to return. Defaults to 50'),
    cursor: z
      .string()
      .min(1)
      .optional()
      .describe('The nextCursor of the previous page, with the same filters'),
  };
}

function nextCursorSchema(z: Zod) {
  return z.string().optional().describe('Missing on the last page');
}

function runRefSchema(z: Zod) {
  return {
    namespace: namespaceSchema(z),
    workflowId: z.string().min(1),
    runId: z
      .string()
      .min(1)
      .describe('The ID of the run, from temporal:list-workflow-runs'),
  };
}

function runSchema(z: Zod) {
  return {
    workflowId: z.string(),
    runId: z.string(),
    workflowType: z.string(),
    status: z.enum(STATUSES),
    taskQueue: z.string().optional(),
    startTime: z.string().optional(),
    closeTime: z.string().optional().describe('Missing while it runs'),
  };
}

function failureSchema(z: Zod) {
  return z
    .array(z.object({ message: z.string(), type: z.string().optional() }))
    .optional();
}

function payloadSchema(z: Zod) {
  return z.object({
    encoding: z.string(),
    sizeBytes: z.number(),
    value: z.any().describe('Missing if it was omitted'),
    omitted: z
      .enum(['not-json', 'too-large'])
      .optional()
      .describe('Why there is no value'),
  });
}

function calendarSchema(z: Zod) {
  return z.object({
    second: z.string(),
    minute: z.string(),
    hour: z.string(),
    dayOfMonth: z.string(),
    month: z.string(),
    dayOfWeek: z.string().describe('0 is Sunday'),
    year: z.string(),
    comment: z.string().optional(),
  });
}

function scheduleSchema(z: Zod) {
  return {
    scheduleId: z.string(),
    workflowType: z.string().optional(),
    paused: z.boolean(),
    note: z.string().optional().describe('Such as why it is paused'),
    spec: z
      .object({
        calendars: z
          .array(calendarSchema(z))
          .describe('As in cron. It runs at the times of any of these'),
        intervals: z.array(
          z.object({
            everySeconds: z.number(),
            offsetSeconds: z.number().optional(),
          }),
        ),
        excluded: z
          .array(calendarSchema(z))
          .describe('It does not run at these times'),
        startTime: z.string().optional(),
        endTime: z.string().optional(),
        jitterSeconds: z
          .number()
          .optional()
          .describe('Each run starts up to this much later'),
        timezone: z
          .string()
          .optional()
          .describe('For the calendars. UTC if missing'),
      })
      .describe('When it runs'),
    recentRuns: z
      .array(
        z.object({
          scheduledTime: z.string().optional(),
          startTime: z.string().optional(),
          workflowId: z.string().optional(),
          runId: z.string().optional(),
          status: z.enum(STATUSES).optional(),
        }),
      )
      .describe('The latest first'),
    nextRunTimes: z
      .array(z.string())
      .describe('When it runs next, or would if it were not paused'),
  };
}
