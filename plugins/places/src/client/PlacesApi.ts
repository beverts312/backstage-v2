import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  PlaceLayout,
  PlacementChange,
} from '@beverts312/backstage-plugin-places-common';

/** The layout of a place, by its full ref. @public */
export interface VersionedLayout {
  placeRef: string;
  /** Goes up with each change. 0 is that of a place that has no layout yet. */
  version: number;
  layout: PlaceLayout;
}

/**
 * What is in a place, in the catalog repo, and where it is, in the places
 * backend.
 *
 * @public
 */
export interface PlacesApi {
  /**
   * Puts an entity in a place, and takes it out of any other. Without `placeRef`,
   * it is in none after. Needs `places.placement.write`.
   */
  setPlace(entityRef: string, placeRef?: string): Promise<PlacementChange>;

  /**
   * The layouts of places. Those that have none are left out, which are all if
   * there is no places backend.
   */
  getLayouts(placeRefs: string[]): Promise<VersionedLayout[]>;

  /**
   * Saves all of the layouts or none. Each has the version that it is a change
   * of, and it fails with a `ConflictError` if there is a newer one. Needs
   * `places.layout.write`.
   */
  saveLayouts(layouts: VersionedLayout[]): Promise<void>;
}

/**
 * The API reference for {@link PlacesApi}.
 *
 * @public
 */
export const placesApiRef = createApiRef<PlacesApi>({
  id: 'plugin.places.api',
});
