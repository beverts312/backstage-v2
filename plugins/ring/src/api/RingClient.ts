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
  RingLiveRequest,
  RingLiveVideo,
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
  /** Its requests go on when the page is closed. */
  private readonly lastingClient: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
    const { discoveryApi, fetchApi } = options;
    this.lastingClient = new DefaultApiClient({
      discoveryApi,
      fetchApi: {
        fetch: (input, init) =>
          fetchApi.fetch(input, { ...init, keepalive: true }),
      },
    });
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

  async startLive(
    deviceId: string,
    body: RingLiveRequest,
  ): Promise<RingLiveVideo> {
    return (
      await check(await this.client.startLive({ path: { deviceId }, body }))
    ).json();
  }

  async endLive(id: string): Promise<void> {
    await check(await this.lastingClient.endLive({ path: { id } }));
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
