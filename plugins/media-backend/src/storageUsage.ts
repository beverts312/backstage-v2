import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  getMediaAssetSpec,
  MediaLocationUsage,
} from '@beverts312/backstage-plugin-media-common';
import { MediaStoreLocation } from '@beverts312/backstage-plugin-media-node';
import { getBucketLocation } from '@beverts312/backstage-plugin-storage-common';
import { StorageCostEstimator } from '@beverts312/backstage-plugin-storage-node';

/** A storage location, and the folder in it that a store is. */
interface Place {
  id: string;
  name: string;
  type?: MediaLocationUsage['type'];
  /** Empty, or ending in `/`. */
  prefix: string;
  /** What the config says, if the catalog says nothing. */
  region?: string;
  vendor?: 'aws' | 'google';
  entity?: Entity;
}

const textOf = (value: unknown) =>
  typeof value === 'string' && value ? value : undefined;

const mediaOf = (entity: Entity) =>
  entity.spec?.media as { store?: unknown; path?: unknown } | undefined;

/**
 * Finds out where the files of a store are. Two stores can be in the same bucket, one from
 * the config and one from the catalog, or one by its name and one by its entity ref.
 */
function createPlaceFinder(
  configured: Map<string, MediaStoreLocation>,
  entities: Entity[],
): (store: string) => Place {
  const byRef = new Map(entities.map(e => [stringifyEntityRef(e), e]));
  const byBucket = new Map<string, Entity>();
  for (const entity of entities) {
    const location = getBucketLocation(entity);
    if (location) {
      byBucket.set(`${location.vendor}/${location.bucket}`, entity);
    }
  }

  const placeOf = (entity: Entity, prefix: string): Place => {
    const location = getBucketLocation(entity);
    const name = entity.metadata.title ?? entity.metadata.name;
    if (!location) {
      const isFolder = entity.spec?.type === 'filesystem';
      return {
        ...{ id: stringifyEntityRef(entity), name, prefix, entity },
        ...(isFolder && { type: 'file' }),
      };
    }
    const { vendor, bucket } = location;
    return {
      ...{ id: `${vendor}/${bucket}`, name, prefix, entity, vendor },
      type: vendor === 'aws' ? 's3' : 'gcs',
    };
  };

  return store => {
    // The config goes first, as it does for the files themselves.
    const known = configured.get(store);
    if (known) {
      const { type, vendor, bucket, region, endpoint, prefix } = known;
      if (!bucket) {
        return { id: `store/${store}`, name: store, type, prefix };
      }
      const id = `${vendor ?? endpoint}/${bucket}`;
      const entity = byBucket.get(id);
      return entity
        ? { ...placeOf(entity, prefix), region }
        : { id, name: bucket, type, prefix, region, vendor };
    }
    const entity = byRef.get(store);
    if (entity) {
      return placeOf(entity, '');
    }
    const named = entities.filter(e => mediaOf(e)?.store === store);
    // With several, it is none of them.
    if (named.length === 1) {
      const path = textOf(mediaOf(named[0])?.path)?.replace(/^\/|\/$/g, '');
      return placeOf(named[0], path ? `${path}/` : '');
    }
    return { id: `store/${store}`, name: store, prefix: '' };
  };
}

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
