import {
  Entity,
  RELATION_DEPENDS_ON,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { useApi } from '@backstage/frontend-plugin-api';
import useAsync from 'react-use/esm/useAsync';

/** The most levels of parent accounts to follow. */
export const MAX_ACCOUNT_DEPTH = 10;

/**
 * The parent accounts of an account, nearest first (account → OU → org).
 * Follows the `parent` field, which the catalog models as a `dependsOn`
 * relation between accounts. Stops at a missing parent, a cycle or
 * {@link MAX_ACCOUNT_DEPTH}.
 */
export function useAccountAncestors(account: Entity) {
  const catalog = useApi(catalogApiRef);
  const ref = stringifyEntityRef(account);
  return useAsync(async () => {
    const ancestors: Entity[] = [];
    const seen = new Set([ref]);
    let current = account;
    while (ancestors.length < MAX_ACCOUNT_DEPTH) {
      const targets = (current.relations ?? [])
        .filter(
          relation =>
            relation.type === RELATION_DEPENDS_ON &&
            relation.targetRef.startsWith('resource:') &&
            !seen.has(relation.targetRef),
        )
        .map(relation => relation.targetRef);
      if (!targets.length) {
        break;
      }
      // An account depends only on its parent, but other reference fields
      // such as `network` also produce dependsOn, so take the account.
      const { items } = await catalog.getEntitiesByRefs({
        entityRefs: targets,
      });
      const parent = items.find(item => item?.spec?.type === 'account');
      if (!parent) {
        break;
      }
      seen.add(stringifyEntityRef(parent));
      ancestors.push(parent);
      current = parent;
    }
    return ancestors;
  }, [catalog, ref]);
}
