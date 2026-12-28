import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  TemporalNamespace,
  TemporalNamespaceList,
  TemporalScheduleDetail,
  TemporalScheduleList,
  TemporalSchedulePayloads,
  TemporalWorkflowRef,
  TemporalWorkflowRunDetail,
  TemporalWorkflowRunList,
  TemporalWorkflowRunPayloads,
} from '@beverts312/backstage-plugin-temporal-common';
import { TemporalApi, TemporalWorkflowRunQuery } from './TemporalApi';

interface JsonResponse<T> {
  ok: boolean;
  json: () => Promise<T>;
}

async function assertOk(response: JsonResponse<unknown>): Promise<void> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
}

/** What a response has, or its error. */
async function bodyOf<T>(response: JsonResponse<T>): Promise<T> {
  await assertOk(response);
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

  async listSchedules(
    namespace: string,
    query: { limit?: number; cursor?: string } = {},
  ): Promise<TemporalScheduleList> {
    return bodyOf(
      await this.client.listSchedules({ path: { namespace }, query }),
    );
  }

  async getSchedule(
    namespace: string,
    scheduleId: string,
  ): Promise<TemporalScheduleDetail> {
    return bodyOf(
      await this.client.getSchedule({ path: { namespace, scheduleId } }),
    );
  }

  async getSchedulePayloads(
    namespace: string,
    scheduleId: string,
  ): Promise<TemporalSchedulePayloads> {
    return bodyOf(
      await this.client.getSchedulePayloads({
        path: { namespace, scheduleId },
      }),
    );
  }

  async pauseSchedule(
    namespace: string,
    scheduleId: string,
    note?: string,
  ): Promise<void> {
    await assertOk(
      await this.client.pauseSchedule({
        path: { namespace, scheduleId },
        body: { note },
      }),
    );
  }

  async unpauseSchedule(
    namespace: string,
    scheduleId: string,
    note?: string,
  ): Promise<void> {
    await assertOk(
      await this.client.unpauseSchedule({
        path: { namespace, scheduleId },
        body: { note },
      }),
    );
  }

  async triggerSchedule(namespace: string, scheduleId: string): Promise<void> {
    await assertOk(
      await this.client.triggerSchedule({ path: { namespace, scheduleId } }),
    );
  }
}
