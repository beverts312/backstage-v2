import { useApi } from '@backstage/frontend-plugin-api';
import {
  HueEvent,
  HueResourceWithState,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { hueApiRef } from './api';
import { HueTargetSnapshot, HueTargetStore } from './HueTargetStore';
import { useLiveReload } from './useLiveReload';

/**
 * The live state of a light, room or zone, and a function to change it.
 * `initial` is shown until the state is loaded, if it is already known.
 */
export function useHueTarget(
  { bridge, resourceId }: HueTargetRef,
  initial?: HueResourceWithState,
): {
  snapshot: HueTargetSnapshot;
  change: (change: HueStateChange) => void;
} {
  const api = useApi(hueApiRef);
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const [snapshot, setSnapshot] = useState<HueTargetSnapshot>({
    resource: initial,
  });
  const storeRef = useRef<HueTargetStore>();

  useEffect(() => {
    const store = new HueTargetStore(
      api,
      { bridge, resourceId },
      setSnapshot,
      initialRef.current,
    );
    storeRef.current = store;
    setSnapshot({ resource: initialRef.current });
    store.load();
    return () => store.stop();
  }, [api, bridge, resourceId]);

  const reload = useCallback(() => {
    storeRef.current?.load();
  }, []);
  const concerns = useCallback(
    (event: HueEvent) =>
      event.bridge === bridge &&
      (event.type !== 'state' || event.resourceIds.includes(resourceId)),
    [bridge, resourceId],
  );
  useLiveReload(reload, concerns);

  const change = useCallback((next: HueStateChange) => {
    storeRef.current?.change(next);
  }, []);
  return { snapshot, change };
}
