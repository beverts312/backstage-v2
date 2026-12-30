import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import { DefaultApiClient } from '@beverts312/backstage-plugin-places-common';
import { PlacesApi } from './PlacesApi';

/**
 * The default {@link PlacesApi}, using the client generated from the places
 * backend's OpenAPI spec.
 *
 * @public
 */
export class PlacesClient implements PlacesApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async setPlace(entityRef: string, placeRef?: string) {
    const response = await this.client.setPlacement({
      body: { entityRef, placeRef },
    });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as unknown as Response);
    }
    return response.json();
  }
}
