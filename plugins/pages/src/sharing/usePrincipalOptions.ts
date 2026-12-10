import { useApi } from '@backstage/frontend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import useAsync from 'react-use/esm/useAsync';

/** A user or group a page can be shared with. */
export interface PrincipalOption {
  /** Its entity ref, such as `group:default/sre`. */
  id: string;
  label: string;
}

/** A user or group's name for display, from its ref, without the catalog. */
export function principalName(ref: string) {
  const [kind, rest = ''] = ref.split(':', 2);
  const name = rest.replace(/^default\//, '');
  return `${name} (${kind})`;
}

/**
 * The catalog's users and groups, to share a page with, sorted by name.
 * Empty while they load, or if the catalog cannot be reached.
 */
export function usePrincipalOptions() {
  const catalogApi = useApi(catalogApiRef);
  const { value = [], loading } = useAsync(async () => {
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
      .map((entity): PrincipalOption => {
        const profile = (
          entity.spec as { profile?: { displayName?: string } } | undefined
        )?.profile;
        const name =
          profile?.displayName ?? entity.metadata.title ?? entity.metadata.name;
        return {
          id: stringifyEntityRef(entity),
          label: `${name} (${entity.kind.toLocaleLowerCase('en-US')})`,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [catalogApi]);
  return { options: value, loading };
}
