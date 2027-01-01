import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { COMPANY_KIND } from '@beverts312/backstage-plugin-contacts-common';
import useAsync from 'react-use/esm/useAsync';

/**
 * The companies in the catalog, as options to choose from.
 *
 * @param chosen - Also has these, which may not be in the catalog.
 */
export function useCompanies(chosen: string[]) {
  const catalogApi = useApi(catalogApiRef);
  const { value } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: COMPANY_KIND },
      fields: ['kind', 'metadata.name', 'metadata.namespace', 'metadata.title'],
    });
    return items
      .map(company => ({
        id: stringifyEntityRef(company),
        label: company.metadata.title ?? company.metadata.name,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [catalogApi]);
  const missing = [...new Set(chosen)]
    .filter(ref => ref && !value?.some(({ id }) => id === ref))
    .map(ref => ({ id: ref, label: parseEntityRef(ref).name }));
  return {
    companies: [...(value ?? []), ...missing],
    /** Once it is known. */
    hasNone: value?.length === 0,
  };
}
