import { useRouteRef } from '@backstage/frontend-plugin-api';
import { TemporalWorkflowRef } from '@beverts312/backstage-plugin-temporal-common';
import { runRouteRef } from './routes';

/** Gives the path of a run's page. */
export function useRunLink() {
  const link = useRouteRef(runRouteRef);
  return (namespace: string, { workflowId, runId }: TemporalWorkflowRef) =>
    link?.({
      namespace,
      // Route refs escape the likes of / and ?, but not this.
      workflowId: workflowId.replace(/%/g, '%25'),
      runId,
    }) ?? '';
}
