import type { Client } from '@temporalio/client';

/**
 * Why there is nothing to say about a namespace or a cluster: it does not have
 * the namespace, or it can't be reached or refused the request. The backend
 * log has the details, which can have internal addresses.
 *
 * @public
 */
export type TemporalNamespaceError = 'not-found' | 'unavailable';

/** A namespace that backend plugins may use. @public */
export interface TemporalNamespace {
  name: string;
  /** The name of its connection in the config. */
  connection: string;
  /** Undefined if there is an `error`, as is everything below but `uiUrl`. */
  state?: 'registered' | 'deprecated' | 'deleted';
  description?: string;
  /** How long closed workflows are kept. */
  retentionSeconds?: number;
  /** Its workflows in the Temporal UI, if the cluster has a `uiBaseUrl`. */
  uiUrl?: string;
  error?: TemporalNamespaceError;
}

/** The configured clusters and their namespaces. @public */
export interface TemporalNamespaceList {
  /** `error` is set if the namespaces of the cluster could not be listed. */
  connections: { name: string; error?: TemporalNamespaceError }[];
  namespaces: TemporalNamespace[];
}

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

  /**
   * A link to a schedule in the Temporal UI, or `undefined` if the cluster has
   * no `uiBaseUrl`.
   */
  getScheduleUiUrl(namespace: string, scheduleId: string): string | undefined;

  /**
   * Every namespace that `getClient` accepts: those that connections list, and
   * those on the default connection's cluster if it doesn't list any.
   *
   * A cluster that is down doesn't fail the call. Its namespaces that are in
   * the config are still there, with an `error`.
   */
  listNamespaces(): Promise<TemporalNamespaceList>;

  /**
   * One namespace, with an `error` if its cluster doesn't have it or is down.
   * Fails if it is not configured, like `getClient`.
   */
  getNamespace(namespace: string): Promise<TemporalNamespace>;
}
