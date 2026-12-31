import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Skeleton } from '@backstage/ui';
import { ItemControlsProps } from '@beverts312/backstage-plugin-places-react';
import { DeviceError } from '@beverts312/backstage-plugin-smart-home-react';
import useAsync from 'react-use/lib/useAsync';
import { EntityControls } from './EntityControls';

/** The controls of a device, in its overlay on a floor plan. */
export function DeviceItemControls({ item }: ItemControlsProps) {
  const catalogApi = useApi(catalogApiRef);
  // Plans don't have the `spec`, which says what to connect to.
  const { value, error, loading } = useAsync(
    () => catalogApi.getEntityByRef(item.ref),
    [catalogApi, item.ref],
  );
  if (loading) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton height={36} />
      </div>
    );
  }
  if (error) {
    return <DeviceError error={error} title="Could not load the device" />;
  }
  return value ? <EntityControls entity={value} /> : null;
}
