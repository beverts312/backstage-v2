import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  TemporalNamespace,
  TemporalNamespaceList,
  TemporalWorkflowRef,
  TemporalWorkflowRunDetail,
  TemporalWorkflowRunList,
  TemporalWorkflowRunPayloads,
} from '@beverts312/backstage-plugin-temporal-common';
import { TemporalApi, TemporalWorkflowRunQuery } from './TemporalApi';

/** What a response has, or its error. */
async function bodyOf<T>(response: {
  ok: boolean;
  json: () => Promise<T>;
}): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

/**
 * The default {@link TemporalApi}, using the client generated from the
 * Temporal backend's OpenAPI spec.
 *
 * @public
 */
export class TemporalClient implements TemporalApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async listNamespaces(): Promise<TemporalNamespaceList> {
    return bodyOf(await this.client.listNamespaces({}));
  }

  async getNamespace(namespace: string): Promise<TemporalNamespace> {
    return bodyOf(await this.client.getNamespace({ path: { namespace } }));
  }

  async listWorkflowRuns(
    namespace: string,
    query: TemporalWorkflowRunQuery = {},
  ): Promise<TemporalWorkflowRunList> {
    return bodyOf(
      await this.client.listWorkflowRuns({ path: { namespace }, query }),
    );
  }

  async getWorkflowRun(
    namespace: string,
    { workflowId, runId }: TemporalWorkflowRef,
  ): Promise<TemporalWorkflowRunDetail> {
    return bodyOf(
      await this.client.getWorkflowRun({
        path: { namespace, workflowId, runId },
      }),
    );
  }

  async getWorkflowRunPayloads(
    namespace: string,
    { workflowId, runId }: TemporalWorkflowRef,
  ): Promise<TemporalWorkflowRunPayloads> {
    return bodyOf(
      await this.client.getWorkflowRunPayloads({
        path: { namespace, workflowId, runId },
      }),
    );
  }
}
