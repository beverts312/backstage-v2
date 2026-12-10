import { useApi } from '@backstage/frontend-plugin-api';
import {
  AuthorizeResult,
  Permission,
  isResourcePermission,
} from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  pagesPageCreatePermission,
  pagesPageDeletePermission,
  pagesPageManageAccessPermission,
  pagesPagePublishPermission,
  pagesPageUpdatePermission,
} from '@beverts312/backstage-plugin-pages-common';
import useAsync from 'react-use/esm/useAsync';

/**
 * Asks the permission API about several permissions at once. Unlike
 * `usePermission`, the answers are not kept in a cache shared by the whole
 * app, so they follow changes to a page's owner and grants. Everything is
 * denied until the answers come back, so no control shows and then vanishes.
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

/** Whether the user may create pages. */
export function useCreatePermission() {
  return useAllowed(
    { canCreate: { permission: pagesPageCreatePermission } },
    [],
  );
}

/** What the user may do to a page. */
export type PagePermissions = ReturnType<typeof usePagePermissions>;

/**
 * What the user may do to a page. Pass a new `refreshKey`, such as the
 * reloaded page, to ask again after its owner or grants may have changed.
 */
export function usePagePermissions(
  pageId: string | undefined,
  refreshKey?: unknown,
) {
  const on = (permission: Permission) => ({ permission, resourceRef: pageId });
  return useAllowed(
    {
      canCreate: { permission: pagesPageCreatePermission },
      canUpdate: on(pagesPageUpdatePermission),
      canPublish: on(pagesPagePublishPermission),
      canDelete: on(pagesPageDeletePermission),
      canManageAccess: on(pagesPageManageAccessPermission),
    },
    [pageId, refreshKey],
  );
}
