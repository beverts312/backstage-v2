import {
  configApiRef,
  identityApiRef,
  useApi,
} from '@backstage/frontend-plugin-api';
import { Entity, RELATION_OWNED_BY } from '@backstage/catalog-model';
import useAsync from 'react-use/esm/useAsync';

/**
 * Whether the user may attach pages to the entity: they or one of their
 * groups own it, or they are in a `pages.admins` group. The pages backend
 * decides the same way, and refuses everyone else.
 */
export function useCanAttach(entity: Entity): {
  loading: boolean;
  canAttach: boolean;
} {
  const identityApi = useApi(identityApiRef);
  const configApi = useApi(configApiRef);
  const { value } = useAsync(async () => {
    const owners = (entity.relations ?? [])
      .filter(relation => relation.type === RELATION_OWNED_BY)
      .map(relation => relation.targetRef.toLowerCase());
    const admins = (configApi.getOptionalStringArray('pages.admins') ?? []).map(
      ref => ref.toLowerCase(),
    );
    const { ownershipEntityRefs } = await identityApi
      .getBackstageIdentity()
      .catch(() => ({ ownershipEntityRefs: [] as string[] }));
    return ownershipEntityRefs
      .map(ref => ref.toLowerCase())
      .some(ref => owners.includes(ref) || admins.includes(ref));
  }, [identityApi, configApi, entity]);
  return { loading: value === undefined, canAttach: value ?? false };
}
