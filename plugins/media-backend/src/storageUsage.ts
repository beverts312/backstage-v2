import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  getMediaAssetSpec,
  MediaLocationUsage,
} from '@beverts312/backstage-plugin-media-common';
import { MediaStoreLocation } from '@beverts312/backstage-plugin-media-node';
import { StorageCostEstimator } from '@beverts312/backstage-plugin-storage-node';
import { createPlaceFinder, Place, textOf } from './places';

/**
 * Adds up the files of assets by where they are. The sizes are those in the assets, so
 * nothing asks the stores.
 */
export function getStorageUsage(options: {
  assets: Entity[];
  /** The buckets and file systems in the catalog. */
  entities: Entity[];
  /** The stores in the config. */
  configured: Map<string, MediaStoreLocation>;
  /** Without it, there are no costs. */
  estimateCost?: StorageCostEstimator;
}): MediaLocationUsage[] {
  const { assets, entities, configured, estimateCost } = options;
  const findPlace = createPlaceFinder(configured, entities);
  const places = new Map<string, Place>();
  /** The sizes of files by their path, for each location. */
  const found = new Map<
    string,
    { place: Place; sizes: Map<string, number | undefined> }
  >();
  for (const asset of assets) {
    const spec = getMediaAssetSpec(asset);
    for (const { store, path, size } of spec?.success ? spec.data.files : []) {
      const place = places.get(store) ?? findPlace(store);
      places.set(store, place);
      const { sizes } = found.get(place.id) ?? { sizes: new Map() };
      const key = `${place.prefix}${path}`;
      sizes.set(key, sizes.get(key) ?? size);
      found.set(place.id, { place, sizes });
    }
  }
  return [...found.values()]
    .map(({ place, sizes }): MediaLocationUsage => {
      const { id, name, type, vendor, entity } = place;
      const known = [...sizes.values()].filter(size => size !== undefined);
      const bytes = known.reduce((sum, size) => sum + size, 0);
      const monthlyCost =
        vendor &&
        known.length > 0 &&
        estimateCost?.({
          vendor,
          bytes,
          region: textOf(entity?.spec?.region) ?? place.region,
          storageClass: textOf(entity?.spec?.storageClass),
        });
      return {
        id,
        name,
        ...(entity && { ref: stringifyEntityRef(entity) }),
        ...(type && { type }),
        files: sizes.size,
        bytes,
        unsizedFiles: sizes.size - known.length,
        ...(typeof monthlyCost === 'number' && { monthlyCost }),
      };
    })
    .sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
}
