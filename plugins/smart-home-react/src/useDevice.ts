import { useApi } from '@backstage/frontend-plugin-api';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import {
  DeviceChange,
  DeviceItem,
  SMART_HOME_SIGNALS_CHANNEL,
  SmartHomeEvent,
} from '@beverts312/backstage-plugin-smart-home-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { smartHomeApiRef } from './api';
import { ChangePaces, DeviceSnapshot, DeviceStore } from './DeviceStore';

/** @public */
export interface UseDeviceOptions {
  entityRef: string;
  /** From the `spec` of the entity, like `deviceId`. Signals go by these. */
  provider: string;
  deviceId: string;
  /** Shown until the state is loaded, if it is already known. */
  initial?: DeviceItem;
  /**
   * How long to wait before sending changes. By default a thermostat waits for the last
   * click, and lights and switches don't. Has to be stable.
   */
  paces?: ChangePaces;
}

/**
 * The live state of a device, and a function to change it. A change shows at once, and
 * is undone if it fails.
 *
 * @public
 */
export function useDevice(options: UseDeviceOptions): {
  snapshot: DeviceSnapshot;
  change: (change: DeviceChange) => void;
} {
  const { deviceId, entityRef, initial, paces, provider } = options;
  const api = useApi(smartHomeApiRef);
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const [snapshot, setSnapshot] = useState<DeviceSnapshot>({ device: initial });
  const storeRef = useRef<DeviceStore>();

  useEffect(() => {
    const store = new DeviceStore(
      {
        load: () => api.getDevice(entityRef, { provider }),
        change: next => api.changeDevice(entityRef, next),
      },
      setSnapshot,
      initialRef.current,
      paces,
    );
    storeRef.current = store;
    setSnapshot({ device: initialRef.current });
    store.load();
    return () => store.stop();
  }, [api, entityRef, provider, paces]);

  const concerns = useCallback(
    (event: SmartHomeEvent) =>
      event.type !== 'state' ||
      event.devices.some(
        device => device.provider === provider && device.deviceId === deviceId,
      ),
    [provider, deviceId],
  );
  const reload = useCallback(() => {
    storeRef.current?.load();
  }, []);
  useLiveReload({ channel: SMART_HOME_SIGNALS_CHANNEL, concerns, reload });

  const change = useCallback((next: DeviceChange) => {
    storeRef.current?.change(next);
  }, []);
  return { snapshot, change };
}
