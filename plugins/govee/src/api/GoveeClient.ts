import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  GoveeLightList,
  GoveeLightWithState,
  GoveeStateChange,
} from '@beverts312/backstage-plugin-govee-common';
import { GoveeApi } from './GoveeApi';

/** How long to wait for other calls to answer with the same request. */
const BATCH_WINDOW_MS = 10;

interface PendingGet {
  deviceId: string;
  resolve: (light: GoveeLightWithState) => void;
  reject: (error: unknown) => void;
}

/**
 * The default {@link GoveeApi}, using the client generated from the Govee
 * backend's OpenAPI spec. Lights asked for at the same time are fetched with one
 * request, so a page can show many.
 *
 * @public
 */
export class GoveeClient implements GoveeApi {
  private readonly client: DefaultApiClient;
  private pending: PendingGet[] = [];

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async listLights(): Promise<GoveeLightList> {
    const response = await this.client.listLights({});
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
    return response.json();
  }

  getLight(deviceId: string): Promise<GoveeLightWithState> {
    return new Promise((resolve, reject) => {
      this.pending.push({ deviceId, resolve, reject });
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
    let items: GoveeLightWithState[] = [];
    if (batch.length > 1) {
      try {
        ({ items } = await this.listLights());
      } catch (error) {
        batch.forEach(({ reject }) => reject(error));
        return;
      }
    }
    for (const { deviceId, resolve, reject } of batch) {
      const light = items.find(item => item.deviceId === deviceId);
      if (light?.state) {
        resolve(light);
      } else {
        // The list does not say why there is no light, or no state.
        this.getOne(deviceId).then(resolve, reject);
      }
    }
  }

  private async getOne(deviceId: string): Promise<GoveeLightWithState> {
    const response = await this.client.getLight({ path: { deviceId } });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
    return response.json();
  }

  async changeState(
    deviceId: string,
    change: GoveeStateChange,
  ): Promise<GoveeLightWithState> {
    const response = await this.client.changeState({
      path: { deviceId },
      body: change,
    });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
    return response.json();
  }
}
