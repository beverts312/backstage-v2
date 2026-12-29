import { useApiHolder } from '@backstage/frontend-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { PlanLayer } from '@beverts312/backstage-plugin-places-react';
import useAsync from 'react-use/lib/useAsync';

/**
 * The layers that the user may have. Those that need a permission are left out
 * until it is known, and if it can't be asked for.
 */
export function useAllowedLayers(layers: PlanLayer[]): PlanLayer[] {
  const permissionApi = useApiHolder().get(permissionApiRef);
  const { value: allowed } = useAsync(async () => {
    const permissions = new Map(
      layers.flatMap(({ permission }) =>
        permission ? [[permission.name, permission] as const] : [],
      ),
    );
    const names = await Promise.all(
      [...permissions.values()].map(async permission => {
        const response = await permissionApi?.authorize({ permission });
        return response?.result === AuthorizeResult.ALLOW
          ? [permission.name]
          : [];
      }),
    );
    return names.flat();
  }, [permissionApi, layers]);
  return layers.filter(
    ({ permission }) => !permission || allowed?.includes(permission.name),
  );
}
