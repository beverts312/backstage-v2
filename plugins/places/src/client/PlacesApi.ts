import { createApiRef } from '@backstage/frontend-plugin-api';
import { PlacementChange } from '@beverts312/backstage-plugin-places-common';

/**
 * Changes what is in a place, in the catalog repo. It needs
 * `places.placement.write`.
 *
 * @public
 */
export interface PlacesApi {
  /**
   * Puts an entity in a place, and takes it out of any other. Without `placeRef`,
   * it is in none after.
   */
  setPlace(entityRef: string, placeRef?: string): Promise<PlacementChange>;
}

/**
 * The API reference for {@link PlacesApi}.
 *
 * @public
 */
export const placesApiRef = createApiRef<PlacesApi>({
  id: 'plugin.places.api',
});
