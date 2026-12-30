import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef, EntityRefLink } from '@backstage/plugin-catalog-react';
import useAsync from 'react-use/esm/useAsync';

/** Whether it is the entity ref of a bucket or file system, and not the name of a store. */
const isRef = (store: string) => store.includes(':');

const storeOf = (entity: Entity) =>
  (entity.spec?.media as { store?: unknown } | undefined)?.store;

/**
 * The entity refs of the stores that are in the catalog. Without those from the app config,
 * which have no entity, and those that the user may not see.
 */
export function useStoreRefs(stores: string[]): Map<string, string> {
  const catalogApi = useApi(catalogApiRef);
  const names = [...new Set(stores)].filter(store => !isRef(store)).sort();
  // Without an answer the names are there as text, which is enough.
  const { value: buckets = [] } = useAsync(
    async () =>
      names.length
        ? (
            await catalogApi.getEntities({
              filter: {
                kind: 'Resource',
                'spec.type': 'bucket',
                'spec.media.store': names,
              },
              fields: [
                'kind',
                'metadata.namespace',
                'metadata.name',
                'spec.media.store',
              ],
            })
          ).items
        : [],
    [catalogApi, names.join()],
  );
  const refs = new Map(stores.filter(isRef).map(ref => [ref, ref]));
  for (const name of names) {
    const found = buckets.filter(entity => storeOf(entity) === name);
    // With several, it is none of them for the backend either.
    if (found.length === 1) {
      refs.set(name, stringifyEntityRef(found[0]));
    }
  }
  return refs;
}

/** The store of a file, with a link to its bucket or file system if that is in the catalog. */
export function StoreName(props: { store: string; entityRef?: string }) {
  const { store, entityRef } = props;
  if (!entityRef) {
    return <>{store}</>;
  }
  return (
    <EntityRefLink entityRef={entityRef} hideIcon>
      {isRef(store) ? undefined : store}
    </EntityRefLink>
  );
}
