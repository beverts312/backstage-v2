import { useApi } from '@backstage/frontend-plugin-api';
import {
  KASA_SIGNALS_CHANNEL,
  KasaEvent,
  KasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { kasaApiRef } from './api';
import { KasaDeviceSnapshot, KasaDeviceStore } from './KasaDeviceStore';

/**
 * The live state of a device, and a function to change it. A change shows at
 * once, and is undone if it fails.
 */
export function useKasaDevice(entityRef: string): {
  snapshot: KasaDeviceSnapshot;
  change: (change: KasaStateChange) => void;
} {
  const api = useApi(kasaApiRef);
  const [snapshot, setSnapshot] = useState<KasaDeviceSnapshot>({});
  const storeRef = useRef<KasaDeviceStore>();

  useEffect(() => {
    const store = new KasaDeviceStore(
      {
        load: () => api.getDevice(entityRef),
        change: next => api.changeState(entityRef, next),
      },
      setSnapshot,
    );
    storeRef.current = store;
    setSnapshot({});
    store.load();
    return () => store.stop();
  }, [api, entityRef]);

  const concerns = useCallback(
    (event: KasaEvent) => event.entityRefs.includes(entityRef),
    [entityRef],
  );
  const reload = useCallback(() => {
    storeRef.current?.load();
  }, []);
  useLiveReload({ channel: KASA_SIGNALS_CHANNEL, concerns, reload });

  const change = useCallback((next: KasaStateChange) => {
    storeRef.current?.change(next);
  }, []);
  return { snapshot, change };
}
