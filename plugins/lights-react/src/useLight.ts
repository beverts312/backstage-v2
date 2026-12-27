import {
  LightStateChange,
  LightWithState,
} from '@beverts312/backstage-plugin-lights-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LightClient, LightSnapshot, LightStore } from './LightStore';
import { useLiveReload } from './useLiveReload';

/**
 * The live state of a light or a group of lights, and a function to change it.
 * A change shows at once, and is undone if it fails.
 *
 * `client` and `concerns` must be stable. Another `client` means another light.
 *
 * @public
 */
export function useLight<TLight extends LightWithState, TEvent>(options: {
  client: LightClient<TLight>;
  /** The signals channel that tells what changed. */
  channel: string;
  /** Whether a message on the channel can be about this light. */
  concerns: (event: TEvent) => boolean;
  /** Shown until the state is loaded, if it is already known. */
  initial?: TLight;
}): {
  snapshot: LightSnapshot<TLight>;
  change: (change: LightStateChange) => void;
} {
  const { client, channel, concerns, initial } = options;
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const [snapshot, setSnapshot] = useState<LightSnapshot<TLight>>({
    light: initial,
  });
  const storeRef = useRef<LightStore<TLight>>();

  useEffect(() => {
    const store = new LightStore(client, setSnapshot, initialRef.current);
    storeRef.current = store;
    setSnapshot({ light: initialRef.current });
    store.load();
    return () => store.stop();
  }, [client]);

  const reload = useCallback(() => {
    storeRef.current?.load();
  }, []);
  useLiveReload({ channel, concerns, reload });

  const change = useCallback((next: LightStateChange) => {
    storeRef.current?.change(next);
  }, []);
  return { snapshot, change };
}
