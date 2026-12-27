import { useApi } from '@backstage/frontend-plugin-api';
import {
  UbiquitiDeviceStatus,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { useCallback } from 'react';
import { ubiquitiApiRef } from './api';
import { usePolled } from './usePolled';

export interface DeviceStatuses {
  /** By MAC address. Undefined while loading, and after an error. */
  devices?: Map<string, UbiquitiDeviceStatus>;
  /** Why the last try failed. */
  error?: Error;
}

/** The live status of a site's devices, kept up to date while visible. */
export function useDeviceStatuses({
  console,
  site,
}: UbiquitiSiteRef): DeviceStatuses {
  const ubiquitiApi = useApi(ubiquitiApiRef);
  const load = useCallback(async () => {
    const { items } = await ubiquitiApi.listDevices({ console, site });
    return new Map(items.map(item => [item.macAddress, item]));
  }, [ubiquitiApi, console, site]);
  const { value: devices, error } = usePolled(load);
  return { devices, error };
}
