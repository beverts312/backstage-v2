import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  RingBucketList,
  RingDevice,
  RingEventKind,
  RingExport,
  RingExportRequest,
  RingExportResult,
  RingHistoryPage,
  RingLinkInfo,
  RingSnapshotResult,
} from '@beverts312/backstage-plugin-ring-common';
import { RingApi } from './RingApi';

async function check<T extends Pick<Response, 'ok'>>(response: T): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as unknown as Response);
  }
  return response;
}

/**
 * The default {@link RingApi}, using the client generated from the Ring backend's OpenAPI
 * spec.
 *
 * @public
 */
export class RingClient implements RingApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async getLink(): Promise<RingLinkInfo> {
    return (await check(await this.client.getLink({}))).json();
  }

  async claimLink(claim: {
    nonce: string;
    time: string;
  }): Promise<RingLinkInfo> {
    return (await check(await this.client.claimLink({ body: claim }))).json();
  }

  async unlink(): Promise<void> {
    await check(await this.client.unlink({}));
  }

  async listDevices(): Promise<RingDevice[]> {
    const response = await check(await this.client.listDevices({}));
    return (await response.json()).items;
  }

  async listEvents(
    filter: { deviceId?: string; kind?: RingEventKind; cursor?: string } = {},
  ): Promise<RingHistoryPage> {
    return (
      await check(await this.client.listEvents({ query: filter }))
    ).json();
  }

  async getSnapshot(
    deviceId: string,
    options: { at?: string } = {},
  ): Promise<RingSnapshotResult> {
    return (
      await check(
        await this.client.getSnapshot({ path: { deviceId }, query: options }),
      )
    ).json();
  }

  async listBuckets(): Promise<RingBucketList> {
    return (await check(await this.client.listBuckets({}))).json();
  }

  async listExports(): Promise<RingExport[]> {
    const response = await check(await this.client.listExports({}));
    return (await response.json()).items;
  }

  async addExports(request: RingExportRequest): Promise<RingExportResult> {
    return (
      await check(await this.client.addExports({ body: request }))
    ).json();
  }

  async retryExport(id: string): Promise<RingExport> {
    return (
      await check(await this.client.retryExport({ path: { id } }))
    ).json();
  }
}
