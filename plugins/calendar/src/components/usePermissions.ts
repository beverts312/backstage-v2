import { useApi } from '@backstage/frontend-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  calendarEventCreatePermission,
  calendarEventDeletePermission,
  calendarEventUpdatePermission,
} from '@beverts312/backstage-plugin-calendar-common';
import useAsync from 'react-use/esm/useAsync';

/** Whether the signed-in user may create, change and delete events. */
export function useCalendarPermissions(): {
  loading: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
} {
  const permissionApi = useApi(permissionApiRef);
  const { value } = useAsync(async () => {
    const check = (permission: typeof calendarEventCreatePermission) =>
      permissionApi
        .authorize({ permission })
        .then(r => r.result === AuthorizeResult.ALLOW)
        .catch(() => false);
    const [canCreate, canUpdate, canDelete] = await Promise.all([
      check(calendarEventCreatePermission),
      check(calendarEventUpdatePermission),
      check(calendarEventDeletePermission),
    ]);
    return { canCreate, canUpdate, canDelete };
  }, [permissionApi]);
  return {
    loading: !value,
    canCreate: value?.canCreate ?? false,
    canUpdate: value?.canUpdate ?? false,
    canDelete: value?.canDelete ?? false,
  };
}
