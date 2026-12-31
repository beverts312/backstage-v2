import { AuthService } from '@backstage/backend-plugin-api';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  getMediaAssetSpec,
  MEDIA_ASSET_KIND,
} from '@beverts312/backstage-plugin-media-common';
import {
  MediaStoreLocation,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { join, relative, sep } from 'path';
import { createPlaceFinder } from '../places';

/**
 * Finds the paths of all files in a bucket or file system that an asset has, whatever the
 * asset calls its store. Also of assets that the user can't see, so don't show them.
 */
export async function getLibraryPaths(
  options: {
    auth: AuthService;
    catalog: CatalogService;
    /** The stores in `media.stores`. */
    configured: Map<string, MediaStoreLocation>;
    stores: MediaStoresService;
  },
  bucket: string,
): Promise<Set<string>> {
  const { auth, catalog, configured, stores } = options;
  const credentials = await auth.getOwnServiceCredentials();
  const [{ items: assets }, { items: entities }] = await Promise.all([
    catalog.getEntities(
      {
        filter: { kind: MEDIA_ASSET_KIND },
        fields: [
          ...['apiVersion', 'kind', 'spec'],
          ...['metadata.name', 'metadata.namespace'],
        ],
      },
      { credentials },
    ),
    catalog.getEntities(
      {
        filter: { kind: 'Resource', 'spec.type': ['bucket', 'filesystem'] },
        fields: ['apiVersion', 'kind', 'metadata', 'spec'],
      },
      { credentials },
    ),
  ]);
  const findPlace = createPlaceFinder(configured, entities);
  const { id } = findPlace(bucket);
  const { root } = await stores.store(bucket);

  /** Turns a path in a store into one in the bucket. Undefined if it is somewhere else. */
  type Translate = (path: string) => string | undefined;
  async function createTranslate(store: string): Promise<Translate> {
    const place = findPlace(store);
    if (place.id === id) {
      return path => `${place.prefix}${path}`;
    }
    // Two folders can be the same, or one in the other.
    const other = root
      ? await stores.store(store).then(
          found => found.root,
          () => undefined, // Such as a store that is gone.
        )
      : undefined;
    if (!root || !other) {
      return () => undefined;
    }
    return path => {
      const inside = relative(root, join(other, path)).split(sep);
      return inside[0] === '..' ? undefined : inside.join('/');
    };
  }

  const translations = new Map<string, Translate>();
  const paths = new Set<string>();
  for (const asset of assets) {
    const spec = getMediaAssetSpec(asset);
    for (const { store, path } of spec?.success ? spec.data.files : []) {
      const translate =
        translations.get(store) ?? (await createTranslate(store));
      translations.set(store, translate);
      const found = translate(path);
      if (found !== undefined) {
        paths.add(found);
      }
    }
  }
  return paths;
}
