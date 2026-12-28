import { TemporalWorkflowStatus } from '@beverts312/backstage-plugin-temporal-common';
import { parseAbsolute } from '@internationalized/date';
import { TemporalWorkflowRunQuery } from '../api';
import { STATUSES } from './format';

/** What a user can filter runs by. */
export type RunFilter = Omit<TemporalWorkflowRunQuery, 'limit' | 'cursor'>;

const TEXTS = [
  'workflowType',
  'workflowId',
  'taskQueue',
  'scheduleId',
] as const;
const TIMES = ['startedAfter', 'startedBefore'] as const;

function isTime(value: string) {
  try {
    return !!parseAbsolute(value, 'UTC');
  } catch {
    return false;
  }
}

/** The filter in a URL, without what isn't valid. */
export function filterFromParams(params: URLSearchParams): RunFilter {
  const filter: RunFilter = {};
  const status = params
    .getAll('status')
    .filter((s): s is TemporalWorkflowStatus => Object.hasOwn(STATUSES, s));
  if (status.length) {
    filter.status = status;
  }
  for (const key of TEXTS) {
    const value = params.get(key)?.trim();
    if (value) {
      filter[key] = value;
    }
  }
  for (const key of TIMES) {
    const value = params.get(key);
    if (value && isTime(value)) {
      filter[key] = value;
    }
  }
  return filter;
}

/** The URL's parameters for a filter, in a fixed order. */
export function filterToParams(filter: RunFilter): URLSearchParams {
  const params = new URLSearchParams();
  filter.status?.forEach(status => params.append('status', status));
  for (const key of [...TEXTS, ...TIMES]) {
    const value = filter[key]?.trim();
    if (value) {
      params.set(key, value);
    }
  }
  return params;
}
