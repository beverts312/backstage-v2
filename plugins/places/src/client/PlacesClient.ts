import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  StoredLayout,
} from '@beverts312/backstage-plugin-places-common';
import { PlacesApi, VersionedLayout } from './PlacesApi';

/** That the backend takes in one request. */
const MAX_PLACES = 1000;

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

  async getLayouts(placeRefs: string[]) {
    const parts = await Promise.all(
      Array.from({ length: Math.ceil(placeRefs.length / MAX_PLACES) }, (_, i) =>
        this.queryLayouts(
          placeRefs.slice(i * MAX_PLACES, (i + 1) * MAX_PLACES),
        ),
      ),
    );
    return parts.flat();
  }

  private async queryLayouts(placeRefs: string[]): Promise<VersionedLayout[]> {
    const response = await this.client.getLayouts({ body: { placeRefs } });
    if (response.status === 404) {
      return []; // There is no places backend, which is optional.
    }
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as unknown as Response);
    }
    // The spec leaves the type of a layout to places-common.
    return (await response.json()).layouts as VersionedLayout[];
  }

  async saveLayouts(layouts: VersionedLayout[]) {
    const response = await this.client.saveLayouts({
      body: { layouts: layouts as StoredLayout[] },
    });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as unknown as Response);
    }
  }
}
