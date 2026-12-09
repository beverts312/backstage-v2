import { useApiHolder } from '@backstage/frontend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import useAsync from 'react-use/esm/useAsync';

/**
 * The catalog's users and groups, as owner choices for an event. `current` is kept as a
 * choice even if the catalog does not have it, so an existing owner shows.
 * Without the catalog in the app, the only choice is `current`.
 */
export function useOwnerOptions(current?: string) {
  const catalogApi = useApiHolder().get(catalogApiRef);
  const { value = [] } = useAsync(async () => {
    if (!catalogApi) {
      return [];
    }
    const { items } = await catalogApi.getEntities({
      filter: { kind: ['User', 'Group'] },
      fields: [
        'kind',
        'metadata.namespace',
        'metadata.name',
        'metadata.title',
        'spec.profile.displayName',
      ],
    });
    return items
      .map(entity => {
        const profile = (
          entity.spec as { profile?: { displayName?: string } } | undefined
        )?.profile;
        const name =
          profile?.displayName ?? entity.metadata.title ?? entity.metadata.name;
        return {
          id: stringifyEntityRef(entity),
          label: `${name} (${entity.kind.toLowerCase()})`,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [catalogApi]);

  if (current && !value.some(option => option.id === current)) {
    return [{ id: current, label: current }, ...value];
  }
  return value;
}
