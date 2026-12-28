import type { Client } from '@temporalio/client';

/** Gives backend plugins clients for the configured clusters. @public */
export interface TemporalClientService {
  /**
   * A client for a namespace. The first call connects to its cluster. Later
   * calls, and other namespaces on the same cluster, share that connection.
   *
   * Don't close the client's connection; that happens at shutdown.
   */
  getClient(namespace: string): Promise<Client>;

  /**
   * A link to a workflow in the Temporal UI, or `undefined` if the cluster has
   * no `uiBaseUrl`. Without a run ID it opens the latest run.
   */
  getUiUrl(
    namespace: string,
    workflowId: string,
    runId?: string,
  ): string | undefined;
}
