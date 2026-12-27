import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  HueResourceList,
  HueResourceWithState,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { HueApi } from './HueApi';

/** How long to wait for other calls to answer with the same request. */
const BATCH_WINDOW_MS = 10;

interface PendingGet {
  target: HueTargetRef;
  resolve: (resource: HueResourceWithState) => void;
  reject: (error: unknown) => void;
}

/**
 * The default {@link HueApi}, using the client generated from the Hue
 * backend's OpenAPI spec. Resources asked for at the same time are fetched with one
 * request, so a page can show many lights.
 *
 * @public
 */
export class HueClient implements HueApi {
  private readonly client: DefaultApiClient;
  private pending: PendingGet[] = [];

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async listResources(): Promise<HueResourceList> {
    const response = await this.client.listResources({});
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
    return response.json();
  }

  getResource(target: HueTargetRef): Promise<HueResourceWithState> {
    return new Promise((resolve, reject) => {
      this.pending.push({ target, resolve, reject });
      if (this.pending.length === 1) {
        setTimeout(() => {
          const batch = this.pending;
          this.pending = [];
          this.getBatch(batch);
        }, BATCH_WINDOW_MS);
      }
    });
  }

  private async getBatch(batch: PendingGet[]) {
    if (batch.length === 1) {
      const [{ target, resolve, reject }] = batch;
      this.getOne(target).then(resolve, reject);
      return;
    }
    try {
      const { items } = await this.listResources();
      // Those not in the list each get their own error. If a bridge is offline
      // it is the same for all of them, so it is only asked once.
      const missing = new Map<string, Promise<HueResourceWithState>>();
      for (const { target, resolve, reject } of batch) {
        const { bridge, resourceId } = target;
        const isOffline = !items.some(item => item.bridge === bridge);
        const found = items.find(
          item => item.bridge === bridge && item.resourceId === resourceId,
        );
        if (found) {
          resolve(found);
        } else {
          const key = JSON.stringify(
            isOffline ? [bridge] : [bridge, resourceId],
          );
          const request = missing.get(key) ?? this.getOne(target);
          missing.set(key, request);
          request.then(resolve, reject);
        }
      }
    } catch (error) {
      batch.forEach(({ reject }) => reject(error));
    }
  }

  private async getOne({
    bridge,
    resourceId,
  }: HueTargetRef): Promise<HueResourceWithState> {
    const response = await this.client.getResource({
      path: { bridge, resourceId },
    });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
    return response.json();
  }

  async changeState(
    { bridge, resourceId }: HueTargetRef,
    change: HueStateChange,
  ): Promise<HueResourceWithState> {
    const response = await this.client.changeState({
      path: { bridge, resourceId },
      body: change,
    });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
    return response.json();
  }
}
