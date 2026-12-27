import { stringifyEntityRef } from '@backstage/catalog-model';
import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import useAsync from 'react-use/lib/useAsync';

/** The groups in the catalog, and the first one that the user is in. */
export function useGroups() {
  const catalogApi = useApi(catalogApiRef);
  const identityApi = useApi(identityApiRef);
  return useAsync(async () => {
    const [{ items }, identity] = await Promise.all([
      catalogApi.getEntities({
        filter: { kind: 'Group' },
        fields: ['kind', 'metadata', 'spec.profile'],
      }),
      identityApi.getBackstageIdentity(),
    ]);
    const groups = items
      .map(entity => {
        const profile = entity.spec?.profile as
          | { displayName?: string }
          | undefined;
        return {
          id: stringifyEntityRef(entity),
          label:
            profile?.displayName ??
            entity.metadata.title ??
            entity.metadata.name,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
    const own = groups.find(({ id }) =>
      identity.ownershipEntityRefs.includes(id),
    );
    return { groups, own: own?.id };
  }, [catalogApi, identityApi]);
}
