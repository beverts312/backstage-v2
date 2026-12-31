import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  Placement,
  StoredLayout,
  TypedResponse,
} from '@beverts312/backstage-plugin-places-common';
import { PlacesApi, VersionedLayout } from './PlacesApi';

/** What it answers. Throws if it is an error. */
async function read<T>(response: TypedResponse<T>): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as unknown as Response);
  }
  return response.json();
}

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

  async hasBackend() {
    return (await this.client.getHealth({})).ok;
  }

  async setPlaces(placements: Placement[]) {
    return read(await this.client.setPlacements({ body: { placements } }));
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
    // The spec leaves the type of a layout to places-common.
    return (await read(response)).layouts as VersionedLayout[];
  }

  async saveLayouts(layouts: VersionedLayout[]) {
    await read(
      await this.client.saveLayouts({
        body: { layouts: layouts as StoredLayout[] },
      }),
    );
  }

  async getLayoutHistory(buildingRef: string, before?: number) {
    return read(
      await this.client.getLayoutHistory({ query: { buildingRef, before } }),
    );
  }

  async getLayoutsAt(buildingRef: string, saveId: number) {
    const { save, layouts } = await read(
      await this.client.getLayoutsAtSave({
        path: { saveId },
        query: { buildingRef },
      }),
    );
    return { save, layouts: layouts as VersionedLayout[] };
  }

  async restoreLayouts(buildingRef: string, saveId: number) {
    await read(
      await this.client.restoreLayouts({ body: { buildingRef, saveId } }),
    );
  }
}
