import { Connection, isGrpcServiceError } from '@temporalio/client';
import { SYSTEM_NAMESPACE } from './config';
import { TemporalNamespace, TemporalNamespaceError } from './types';

/** gRPC's status code for something that doesn't exist. */
const GRPC_NOT_FOUND = 5;

/** So that a cluster that stopped answering doesn't hold up a page. */
const TIMEOUT_MS = 10_000;

/** What a cluster says about a namespace. */
export type NamespaceDetails = Pick<
  TemporalNamespace,
  'state' | 'description' | 'retentionSeconds'
>;

type DescribeResponse = Awaited<
  ReturnType<Connection['workflowService']['describeNamespace']>
>;

/** By their number in Temporal's API. */
const STATES: Record<number, TemporalNamespace['state']> = {
  1: 'registered',
  2: 'deprecated',
  3: 'deleted',
};

function toDetails({
  namespaceInfo,
  config,
}: Pick<DescribeResponse, 'namespaceInfo' | 'config'>): NamespaceDetails {
  const state = STATES[namespaceInfo?.state ?? 0];
  const description = namespaceInfo?.description;
  const retention = config?.workflowExecutionRetentionTtl?.seconds;
  return {
    ...(state ? { state } : {}),
    ...(description ? { description } : {}),
    ...(retention ? { retentionSeconds: Number(retention) } : {}),
  };
}

export async function describeNamespace(
  connection: Connection,
  namespace: string,
): Promise<NamespaceDetails> {
  return connection.withDeadline(Date.now() + TIMEOUT_MS, async () =>
    toDetails(
      await connection.workflowService.describeNamespace({ namespace }),
    ),
  );
}

/** Every namespace on a cluster, except Temporal's own. */
export async function describeAllNamespaces(
  connection: Connection,
): Promise<Map<string, NamespaceDetails>> {
  return connection.withDeadline(Date.now() + TIMEOUT_MS, async () => {
    const found = new Map<string, NamespaceDetails>();
    let nextPageToken: Uint8Array | undefined;
    do {
      const page = await connection.workflowService.listNamespaces({
        pageSize: 100,
        nextPageToken,
      });
      for (const item of page.namespaces) {
        const name = item.namespaceInfo?.name;
        if (name && name !== SYSTEM_NAMESPACE) {
          found.set(name, toDetails(item));
        }
      }
      nextPageToken = page.nextPageToken;
    } while (nextPageToken?.length);
    return found;
  });
}

export function toNamespaceError(error: unknown): TemporalNamespaceError {
  return isGrpcServiceError(error) && error.code === GRPC_NOT_FOUND
    ? 'not-found'
    : 'unavailable';
}
