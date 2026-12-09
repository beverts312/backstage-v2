import { configApiRef, useApi } from '@backstage/frontend-plugin-api';
import { useMemo } from 'react';

/**
 * An event category from `calendar.categories`.
 *
 * @public
 */
export interface CalendarCategory {
  id: string;
  label: string;
  color?: string;
}

/** The configured categories, and a lookup by ID. */
export function useCategories(): {
  categories: CalendarCategory[];
  byId: (id: string | null | undefined) => CalendarCategory | undefined;
} {
  const configApi = useApi(configApiRef);
  return useMemo(() => {
    const categories = (
      configApi.getOptionalConfigArray('calendar.categories') ?? []
    ).map(c => ({
      id: c.getString('id'),
      label: c.getString('label'),
      color: c.getOptionalString('color'),
    }));
    const map = new Map(categories.map(c => [c.id, c]));
    return {
      categories,
      byId: id => (id ? map.get(id) : undefined),
    };
  }, [configApi]);
}
