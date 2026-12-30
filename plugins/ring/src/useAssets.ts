import { stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { MEDIA_ASSET_KIND } from '@beverts312/backstage-plugin-media-common';
import { RingExport } from '@beverts312/backstage-plugin-ring-common';
import { useCallback } from 'react';
import { useRingData } from './useRingData';

/** So that the URL doesn't get too long. */
const AT_ONCE = 40;
const idOf = (bucketRef: string, key: string) => `${bucketRef} ${key}`;

/** Which media assets there are of exported recordings, that the user can see. */
export function useAssets(exports: RingExport[]) {
  const catalogApi = useApi(catalogApiRef);
  // Stays the same while the files do.
  const keys = JSON.stringify(
    exports.flatMap(({ files }) => files.map(({ key }) => key)).sort(),
  );
  const load = useCallback(async () => {
    const paths: string[] = JSON.parse(keys);
    const assets = new Map<string, string>();
    for (let i = 0; i < paths.length; i += AT_ONCE) {
      const { items } = await catalogApi.getEntities({
        filter: {
          kind: MEDIA_ASSET_KIND,
          'spec.files.path': paths.slice(i, i + AT_ONCE),
        },
        fields: ['kind', 'metadata.name', 'metadata.namespace', 'spec.files'],
      });
      for (const entity of items) {
        const files = entity.spec?.files as
          | Array<{ store?: string; path?: string }>
          | undefined;
        for (const { store, path } of files ?? []) {
          if (store && path) {
            assets.set(idOf(store, path), stringifyEntityRef(entity));
          }
        }
      }
    }
    return assets;
  }, [catalogApi, keys]);
  // An export also changes when it is imported.
  const { value, reload } = useRingData(load, { withExports: true });
  return {
    /** The entity ref of the asset of a file. */
    find: (bucketRef: string, key: string) => value?.get(idOf(bucketRef, key)),
    reload,
  };
}
