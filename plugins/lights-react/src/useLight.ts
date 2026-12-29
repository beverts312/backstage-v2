import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import {
  LightStateChange,
  LightWithState,
} from '@beverts312/backstage-plugin-lights-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LightClient, LightSnapshot, LightStore } from './LightStore';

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
  /**
   * The least time between two changes, for lights with a request limit. While
   * a slider is dragged, only its last position is sent after this. 100 ms if
   * not given.
   */
  changeIntervalMs?: number;
}): {
  snapshot: LightSnapshot<TLight>;
  change: (change: LightStateChange) => void;
} {
  const { client, channel, concerns, initial, changeIntervalMs } = options;
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const [snapshot, setSnapshot] = useState<LightSnapshot<TLight>>({
    light: initial,
  });
  const storeRef = useRef<LightStore<TLight>>();

  useEffect(() => {
    const store = new LightStore(
      client,
      setSnapshot,
      initialRef.current,
      changeIntervalMs,
    );
    storeRef.current = store;
    setSnapshot({ light: initialRef.current });
    store.load();
    return () => store.stop();
  }, [client, changeIntervalMs]);

  const reload = useCallback(() => {
    storeRef.current?.load();
  }, []);
  useLiveReload({ channel, concerns, reload });

  const change = useCallback((next: LightStateChange) => {
    storeRef.current?.change(next);
  }, []);
  return { snapshot, change };
}
