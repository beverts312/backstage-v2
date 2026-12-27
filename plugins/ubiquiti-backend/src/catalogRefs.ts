import { BackstageCredentials } from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';

export const REF_FIELDS = ['kind', 'metadata.name', 'metadata.namespace'];

/** Those of the refs that are in the catalog, as far as one may see. */
export async function findExistingRefs(
  catalog: CatalogService,
  refs: Array<string | undefined>,
  credentials: BackstageCredentials,
): Promise<Set<string>> {
  const entityRefs = [...new Set(refs.flatMap(ref => ref ?? []))];
  if (!entityRefs.length) {
    return new Set();
  }
  const { items } = await catalog.getEntitiesByRefs(
    { entityRefs, fields: REF_FIELDS },
    { credentials },
  );
  return new Set(items.flatMap(item => (item ? stringifyEntityRef(item) : [])));
}
