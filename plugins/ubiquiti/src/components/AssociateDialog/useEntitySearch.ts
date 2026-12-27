import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  isUbiquitiDevice,
  isUbiquitiSite,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { useState } from 'react';
import useAsync from 'react-use/lib/useAsync';
import useDebounce from 'react-use/lib/useDebounce';

const LIMIT = 20;

export interface FoundEntity {
  ref: string;
  title: string;
  /** Its type or kind. */
  type: string;
}

export const toFoundEntity = (entity: Entity): FoundEntity => ({
  ref: stringifyEntityRef(entity),
  title: entity.metadata.title ?? entity.metadata.name,
  type: String(entity.spec?.type ?? entity.kind),
});

/** The first entities with a text in their name, title or type. */
export function useEntitySearch(text: string) {
  const catalogApi = useApi(catalogApiRef);
  const [term, setTerm] = useState(text);
  useDebounce(() => setTerm(text.trim()), 250, [text]);
  const { value, error, loading } = useAsync(async () => {
    const { items, totalItems } = await catalogApi.queryEntities({
      limit: LIMIT,
      orderFields: { field: 'metadata.name', order: 'asc' },
      fields: [
        'kind',
        'metadata.name',
        'metadata.namespace',
        'metadata.title',
        'metadata.annotations',
        'spec.type',
      ],
      ...(term && {
        fullTextFilter: {
          term,
          fields: ['metadata.name', 'metadata.title', 'spec.type'],
        },
      }),
    });
    return {
      hasMore: totalItems > items.length,
      entities: items
        // These always are in their own site.
        .filter(entity => !isUbiquitiSite(entity) && !isUbiquitiDevice(entity))
        .map(toFoundEntity),
    };
  }, [catalogApi, term]);
  return { ...value, error, isLoading: loading || term !== text.trim() };
}
