import { useCallback, useEffect, useRef, useState } from 'react';

/** UniFi doesn't tell when something changes. */
const POLL_INTERVAL_MS = 30_000;

export interface Polled<T> {
  /** Undefined while loading for the first time, and after an error. */
  value?: T;
  /** Why the last try failed. */
  error?: Error;
  /** Also while loading again. */
  isLoading: boolean;
  reload: () => void;
}

/**
 * What `load` gives, kept up to date while the page is visible. Starts over
 * when `load` changes, so it must be stable.
 */
export function usePolled<T>(load: () => Promise<T>): Polled<T> {
  const [state, setState] = useState<Omit<Polled<T>, 'reload'>>({
    isLoading: true,
  });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    setState(previous => ({ ...previous, isLoading: true }));
    const next = await load().then(
      value => ({ value, isLoading: false }),
      // Without the old value: it may not be true any more.
      (error: Error) => ({ error, isLoading: false }),
    );
    if (call === latest.current) {
      setState(next);
    }
  }, [load]);

  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);

  useEffect(() => {
    const reloadIfVisible = () => {
      if (document.visibilityState === 'visible') {
        reload();
      }
    };
    setState({ isLoading: true });
    reload();
    const timer = setInterval(reloadIfVisible, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', reloadIfVisible);
    return () => {
      ignorePending();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', reloadIfVisible);
    };
  }, [reload, ignorePending]);

  return { ...state, reload };
}
