import { Entity } from '@backstage/catalog-model';
import { CatalogApi } from '@backstage/plugin-catalog-react';

/**
 * The first entities in an order, and how many there are in all. Those without a field that
 * they are sorted by come last. `queryEntities` would leave them out, and not count them.
 */
export async function listEntities(
  catalogApi: CatalogApi,
  options: {
    filter: Record<string, string>;
    order: Array<{ field: string; order: 'asc' | 'desc' }>;
    limit: number;
  },
): Promise<{ items: Entity[]; totalItems: number }> {
  const { filter, order, limit } = options;
  const [{ items }, { totalItems }] = await Promise.all([
    catalogApi.getEntities({ filter, order, limit }),
    catalogApi.queryEntities({ filter, limit: 0 }),
  ]);
  return { items, totalItems };
}
