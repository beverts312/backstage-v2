import { useApiHolder } from '@backstage/frontend-plugin-api';
import { signalApiRef } from '@backstage/plugin-signals-react';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import {
  RING_SIGNALS_CHANNEL,
  RingSignal,
} from '@beverts312/backstage-plugin-ring-common';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Exports change often while they run, and nothing else does because of them. */
const isNoExport = ({ type }: RingSignal) => type !== 'export';
const anything = () => true;
const COALESCE_MS = 500;
/** Ring has the recording once the event is over, so it takes a while to be listed. */
const HAPPENED_MS = 2 * 60_000;

/**
 * What `load` gives, kept up to date. Loads again when it changes, so it must be stable.
 * Meanwhile, `value` is what there was before. If only an update fails, it stays, next to
 * the error. Only `withExports` also does so when an export changes.
 */
export function useRingData<T>(
  load: () => Promise<T>,
  { withExports = false } = {},
) {
  const [state, setState] = useState<{
    load?: () => Promise<T>;
    value?: T;
    error?: Error;
  }>({});
  const latest = useRef(0);

  const reload = useCallback(() => {
    const call = ++latest.current;
    const finish = (change: { value?: T; error?: Error }) => {
      // Another one may have started, or the page may be gone.
      if (call === latest.current) {
        setState(previous => ({
          ...(previous.load === load && { value: previous.value }),
          ...change,
          load,
        }));
      }
    };
    load().then(
      value => finish({ value }),
      error => finish({ error }),
    );
  }, [load]);
  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);
  useEffect(() => {
    reload();
    return ignorePending;
  }, [reload, ignorePending]);
  useLiveReload({
    channel: RING_SIGNALS_CHANNEL,
    concerns: withExports ? anything : isNoExport,
    reload,
    coalesceMs: COALESCE_MS,
  });
  return {
    value: state.value,
    error: state.load === load ? state.error : undefined,
    isLoading: state.load !== load,
    reload,
  };
}

/** The last motion or doorbell press, for as long as it may not be listed yet. */
export function useJustHappened(deviceId?: string) {
  const signals = useApiHolder().get(signalApiRef);
  const [last, setLast] = useState<RingSignal & { at: Date }>();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const subscription = signals?.subscribe(RING_SIGNALS_CHANNEL, message => {
      const signal = message as unknown as RingSignal;
      if (
        (signal.type === 'motion' || signal.type === 'ding') &&
        (!deviceId || signal.deviceId === deviceId)
      ) {
        setLast({ ...signal, at: new Date() });
        clearTimeout(timer);
        timer = setTimeout(() => setLast(undefined), HAPPENED_MS);
      }
    });
    return () => {
      subscription?.unsubscribe();
      clearTimeout(timer);
    };
  }, [signals, deviceId]);
  return last;
}
