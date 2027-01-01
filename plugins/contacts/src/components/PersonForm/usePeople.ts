import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import useAsync from 'react-use/esm/useAsync';
import { nameOf } from '../../nameOf';

/**
 * Everyone in the catalog, as options to choose from.
 *
 * @param chosen - Also has these, which may not be in the catalog.
 * @param self - Without this one.
 */
export function usePeople(chosen: string[], self: string) {
  const catalogApi = useApi(catalogApiRef);
  const { value: users = [] } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: 'user' },
      fields: [
        'kind',
        'metadata.name',
        'metadata.namespace',
        'spec.profile.displayName',
      ],
    });
    return items
      .map(user => ({ id: stringifyEntityRef(user), label: nameOf(user) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [catalogApi]);
  const missing = [...new Set(chosen)]
    .filter(ref => ref && !users.some(({ id }) => id === ref))
    .map(ref => ({ id: ref, label: parseEntityRef(ref).name }));
  return [...users.filter(({ id }) => id !== self), ...missing];
}
