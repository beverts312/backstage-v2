import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  HueResourceWithState,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { HueApi } from './HueApi';

/**
 * The default {@link HueApi}, using the client generated from the Hue
 * backend's OpenAPI spec.
 *
 * @public
 */
export class HueClient implements HueApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async getResource({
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
