import { useApi } from '@backstage/frontend-plugin-api';
import {
  UbiquitiDeviceStatus,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { useEffect, useState } from 'react';
import { ubiquitiApiRef } from './api';

/** UniFi doesn't tell when something changes. */
const POLL_INTERVAL_MS = 30_000;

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
  const [statuses, setStatuses] = useState<DeviceStatuses>({});

  useEffect(() => {
    let latest = 0;
    const load = async () => {
      const call = ++latest;
      const next = await ubiquitiApi.listDevices({ console, site }).then(
        ({ items }): DeviceStatuses => ({
          devices: new Map(items.map(item => [item.macAddress, item])),
        }),
        // Without the old ones: they may not be true any more.
        (error): DeviceStatuses => ({ error }),
      );
      if (call === latest) {
        setStatuses(next);
      }
    };
    const loadIfVisible = () => {
      if (document.visibilityState === 'visible') {
        load();
      }
    };
    setStatuses({});
    load();
    const timer = setInterval(loadIfVisible, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', loadIfVisible);
    return () => {
      latest = -1;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', loadIfVisible);
    };
  }, [ubiquitiApi, console, site]);

  return statuses;
}
