import { stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  getPlaceSpec,
  isPlace,
  PLACE_KIND,
} from '@beverts312/backstage-plugin-places-common';
import useAsync from 'react-use/lib/useAsync';

/**
 * The buildings and rooms in the catalog, each building before its rooms. There
 * are none without the places plugin.
 */
export function usePlaces() {
  const catalogApi = useApi(catalogApiRef);
  return useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: PLACE_KIND },
      fields: ['apiVersion', 'kind', 'metadata', 'spec'],
    });
    const places = items.filter(isPlace).map(entity => {
      const spec = getPlaceSpec(entity);
      return {
        id: stringifyEntityRef(entity),
        title: entity.metadata.title ?? entity.metadata.name,
        parent:
          spec?.success && spec.data.type === 'room'
            ? spec.data.parent
            : undefined,
      };
    });
    const titles = new Map(places.map(({ id, title }) => [id, title]));
    return places
      .map(({ id, title, parent }) => {
        // Every building can have a kitchen.
        const building = parent && titles.get(parent);
        return { id, label: building ? `${building} / ${title}` : title };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [catalogApi]);
}
