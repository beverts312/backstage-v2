import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  LayoutHistory,
  LayoutSave,
  PlaceLayout,
  Placement,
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
  /** Whether there is a places backend, which is optional. */
  hasBackend(): Promise<boolean>;

  /**
   * Puts each entity in a place, and takes it out of any other. Without `placeRef`, it
   * is in none after. It does all of them in one commit, or none. Needs
   * `places.placement.write`.
   */
  setPlaces(placements: Placement[]): Promise<PlacementChange>;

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

  /**
   * The saves that changed the layout of a building, or of a room or outdoor
   * place of it, the newest first.
   *
   * @param before - The ID of the last one of the page before.
   */
  getLayoutHistory(
    buildingRef: string,
    before?: number,
  ): Promise<LayoutHistory>;

  /**
   * The layouts of a building, and of its rooms and outdoor places, as they were
   * right after a save.
   */
  getLayoutsAt(
    buildingRef: string,
    saveId: number,
  ): Promise<{ save: LayoutSave; layouts: VersionedLayout[] }>;

  /**
   * Makes the layouts what they were right after a save, as a new save. Needs
   * `places.layout.write`.
   */
  restoreLayouts(buildingRef: string, saveId: number): Promise<void>;
}

/**
 * The API reference for {@link PlacesApi}.
 *
 * @public
 */
export const placesApiRef = createApiRef<PlacesApi>({
  id: 'plugin.places.api',
});
