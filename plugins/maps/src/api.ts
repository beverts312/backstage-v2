import { ResponseError } from '@backstage/errors';
import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  Location,
  MAPS_PLUGIN_ID,
} from '@beverts312/backstage-plugin-maps-common';

/** What the maps backend has. */
export interface MapsApi {
  /** The buildings and contacts that the user may see, by title. */
  getLocations(): Promise<Location[]>;
  /** The page with Google's map, for a frame. */
  getFrameUrl(): Promise<string>;
}

export const mapsApiRef = createApiRef<MapsApi>().with({
  id: 'plugin.maps.service',
  pluginId: MAPS_PLUGIN_ID,
});

export class MapsClient implements MapsApi {
  private readonly client: DefaultApiClient;

  constructor(
    private readonly options: {
      discoveryApi: DiscoveryApi;
      fetchApi: FetchApi;
    },
  ) {
    this.client = new DefaultApiClient(options);
  }

  async getLocations() {
    const response = await this.client.listLocations({});
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as unknown as Response);
    }
    const body = await response.json();
    return 'items' in body ? body.items : [];
  }

  async getFrameUrl() {
    const url = await this.options.discoveryApi.getBaseUrl(MAPS_PLUGIN_ID);
    return `${url}/frame`;
  }
}
