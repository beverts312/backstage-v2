import { useApiHolder } from '@backstage/frontend-plugin-api';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import useAsync from 'react-use/lib/useAsync';

/**
 * The extensions, such as layers, that the user may have. Those that need a permission are left out
 * until it is known, and if it can't be asked for.
 */
export function useAllowed<T extends { permission?: BasicPermission }>(
  extensions: T[],
): T[] {
  const permissionApi = useApiHolder().get(permissionApiRef);
  const { value: allowed } = useAsync(async () => {
    const permissions = new Map(
      extensions.flatMap(({ permission }) =>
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
  }, [permissionApi, extensions]);
  return extensions.filter(
    ({ permission }) => !permission || allowed?.includes(permission.name),
  );
}
