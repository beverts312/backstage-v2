import { useApiHolder } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { placesPlacementWritePermission } from '@beverts312/backstage-plugin-places-common';
import useAsync from 'react-use/lib/useAsync';
import { placesApiRef } from '../client';

/**
 * Whether the user may say in which place things are. Not without the places plugin or its
 * backend, whatever the permission policy says.
 *
 * @public
 */
export function useCanSetPlaces(): boolean {
  const placesApi = useApiHolder().get(placesApiRef);
  const { allowed } = usePermission({
    permission: placesPlacementWritePermission,
  });
  const { value } = useAsync(
    async () => (allowed && (await placesApi?.hasBackend())) || false,
    [allowed, placesApi],
  );
  return value ?? false;
}
