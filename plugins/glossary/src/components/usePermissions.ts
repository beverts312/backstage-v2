import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  AuthorizeResult,
  Permission,
  isResourcePermission,
} from '@backstage/plugin-permission-common';
import {
  glossaryChangeRequestCreatePermission,
  glossaryTermCreatePermission,
  glossaryTermDeletePermission,
  glossaryTermUpdatePermission,
} from '@internal/backstage-plugin-glossary-common';
import { useApi, identityApiRef } from '@backstage/frontend-plugin-api';
import useAsync from 'react-use/esm/useAsync';

/**
 * Asks the permission API about several permissions at once. Unlike
 * `usePermission`, the answers are not kept in a cache shared by the whole
 * app, so they follow the term and the signed-in user.
 */
function useAllowed<K extends string>(
  checks: Record<K, { permission: Permission; resourceRef?: string }>,
  deps: unknown[],
): { loading: boolean } & Record<K, boolean> {
  const permissionApi = useApi(permissionApiRef);
  const { value } = useAsync(async () => {
    const entries = await Promise.all(
      (Object.keys(checks) as K[]).map(async key => {
        const { permission, resourceRef } = checks[key];
        if (isResourcePermission(permission) && !resourceRef) {
          return [key, false] as const;
        }
        const { result } = await permissionApi
          .authorize({ permission, resourceRef })
          .catch(() => ({ result: AuthorizeResult.DENY }));
        return [key, result === AuthorizeResult.ALLOW] as const;
      }),
    );
    return Object.fromEntries(entries) as Record<K, boolean>;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permissionApi, ...deps]);

  const allowed = Object.fromEntries(
    (Object.keys(checks) as K[]).map(key => [key, value?.[key] ?? false]),
  ) as Record<K, boolean>;
  return { loading: !value, ...allowed };
}

/** Whether the user may create terms directly, or only propose them. */
export function useCreatePermissions() {
  return useAllowed(
    {
      canCreate: { permission: glossaryTermCreatePermission },
      canPropose: { permission: glossaryChangeRequestCreatePermission },
    },
    [],
  );
}

/** Whether the user may change or delete a term directly, or only propose. */
export function useTermPermissions(termId: string | undefined) {
  return useAllowed(
    {
      canUpdate: {
        permission: glossaryTermUpdatePermission,
        resourceRef: termId,
      },
      canDelete: {
        permission: glossaryTermDeletePermission,
        resourceRef: termId,
      },
      canPropose: { permission: glossaryChangeRequestCreatePermission },
    },
    [termId],
  );
}

/** The signed-in user's entity ref, once known. */
export function useUserEntityRef(): string | undefined {
  const identityApi = useApi(identityApiRef);
  const { value } = useAsync(
    async () => (await identityApi.getBackstageIdentity()).userEntityRef,
    [identityApi],
  );
  return value;
}
