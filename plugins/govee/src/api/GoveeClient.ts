import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  GoveeLightWithState,
  GoveeStateChange,
} from '@beverts312/backstage-plugin-govee-common';
import { GoveeApi } from './GoveeApi';

/**
 * The default {@link GoveeApi}, using the client generated from the Govee
 * backend's OpenAPI spec.
 *
 * @public
 */
export class GoveeClient implements GoveeApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async getLight(deviceId: string): Promise<GoveeLightWithState> {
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
