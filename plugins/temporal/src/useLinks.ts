import { useRouteRef } from '@backstage/frontend-plugin-api';
import { TemporalWorkflowRef } from '@beverts312/backstage-plugin-temporal-common';
import { runRouteRef, scheduleRouteRef } from './routes';

/** Route refs escape the likes of / and ?, but not this. */
const escapePercent = (id: string) => id.replace(/%/g, '%25');

/** Gives the path of a run's page. */
export function useRunLink() {
  const link = useRouteRef(runRouteRef);
  return (namespace: string, { workflowId, runId }: TemporalWorkflowRef) =>
    link?.({ namespace, workflowId: escapePercent(workflowId), runId }) ?? '';
}

/** Gives the path of a schedule's page. */
export function useScheduleLink() {
  const link = useRouteRef(scheduleRouteRef);
  return (namespace: string, scheduleId: string) =>
    link?.({ namespace, scheduleId: escapePercent(scheduleId) }) ?? '';
}
