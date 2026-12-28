import { InputError } from '@backstage/errors';
import { TemporalWorkflowStatus } from '@beverts312/backstage-plugin-temporal-common';

/** What to list. A run has to match everything that is set. */
export interface WorkflowRunFilter {
  status?: TemporalWorkflowStatus[];
  workflowType?: string;
  /** The start of the workflow ID. */
  workflowId?: string;
  taskQueue?: string;
  scheduleId?: string;
  startedAfter?: string;
  startedBefore?: string;
}

/** Temporal's names for statuses in queries. */
const STATUS_NAMES: Record<TemporalWorkflowStatus, string> = {
  running: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  canceled: 'Canceled',
  terminated: 'Terminated',
  'continued-as-new': 'ContinuedAsNew',
  'timed-out': 'TimedOut',
  paused: 'Paused',
};

/** Temporal has no parameters for queries, so everything goes through here. */
function quote(value: string): string {
  if (value.includes('\\')) {
    // Temporal finds nothing for these, however they are escaped.
    throw new InputError("Can't filter on a value with a backslash");
  }
  return `'${value.replace(/'/g, "''")}'`;
}

/** A date, or a time with an offset. `Date` alone accepts nearly any text. */
const ISO_TIME = /^\d{4}-\d\d-\d\d(T[\d:.]+(Z|[+-]\d\d:\d\d))?$/;

function quoteTime(value: string): string {
  const time = new Date(value);
  if (!ISO_TIME.test(value) || Number.isNaN(time.getTime())) {
    throw new InputError(
      `'${value}' is not a time such as 2026-12-01T00:00:00Z`,
    );
  }
  return quote(time.toISOString());
}

/** The filter in Temporal's query language. */
export function toVisibilityQuery(filter: WorkflowRunFilter): string {
  const conditions: string[] = [];
  const add = (
    value: string | undefined,
    before: string,
    format: (text: string) => string = quote,
  ) => {
    if (value !== undefined) {
      conditions.push(`${before} ${format(value)}`);
    }
  };
  if (filter.status?.length) {
    const names = filter.status.map(status => quote(STATUS_NAMES[status]));
    conditions.push(`ExecutionStatus IN (${names.join(', ')})`);
  }
  add(filter.workflowType, 'WorkflowType =');
  add(filter.workflowId, 'WorkflowId STARTS_WITH');
  add(filter.taskQueue, 'TaskQueue =');
  add(filter.scheduleId, 'TemporalScheduledById =');
  add(filter.startedAfter, 'StartTime >=', quoteTime);
  add(filter.startedBefore, 'StartTime <', quoteTime);
  return conditions.join(' AND ');
}
