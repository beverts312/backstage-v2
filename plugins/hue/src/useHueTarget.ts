import { useApi, useApiHolder } from '@backstage/frontend-plugin-api';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  HUE_SIGNALS_CHANNEL,
  HueEvent,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { hueApiRef } from './api';
import { HueTargetSnapshot, HueTargetStore } from './HueTargetStore';

/** For when signals are not installed, or one was missed. */
const POLL_INTERVAL_MS = 30_000;

const concerns = (event: HueEvent, { bridge, resourceId }: HueTargetRef) =>
  event.bridge === bridge &&
  (event.type !== 'state' || event.resourceIds.includes(resourceId));

/** The live state of a light, room or zone, and a function to change it. */
export function useHueTarget({ bridge, resourceId }: HueTargetRef): {
  snapshot: HueTargetSnapshot;
  change: (change: HueStateChange) => void;
} {
  const api = useApi(hueApiRef);
  const signals = useApiHolder().get(signalApiRef);
  const [snapshot, setSnapshot] = useState<HueTargetSnapshot>({});
  const storeRef = useRef<HueTargetStore>();

  useEffect(() => {
    const target = { bridge, resourceId };
    const store = new HueTargetStore(api, target, setSnapshot);
    storeRef.current = store;
    setSnapshot({});
    store.load();

    const subscription = signals?.subscribe(HUE_SIGNALS_CHANNEL, message => {
      if (concerns(message as HueEvent, target)) {
        store.load();
      }
    });
    const loadIfVisible = () => {
      if (document.visibilityState === 'visible') {
        store.load();
      }
    };
    const timer = setInterval(loadIfVisible, POLL_INTERVAL_MS);
    // A phone that was asleep may have missed signals.
    document.addEventListener('visibilitychange', loadIfVisible);
    return () => {
      store.stop();
      subscription?.unsubscribe();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', loadIfVisible);
    };
  }, [api, signals, bridge, resourceId]);

  const change = useCallback((next: HueStateChange) => {
    storeRef.current?.change(next);
  }, []);
  return { snapshot, change };
}
