import { useCallback, useEffect, useRef, useState } from 'react';

export interface Loaded<T> {
  /** While loading, what there was before. Undefined after an error. */
  value?: T;
  error?: Error;
  isLoading: boolean;
  reload: () => void;
}

/** What `load` gives. Loads again when it changes, so it must be stable. */
export function useLoad<T>(load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<Omit<Loaded<T>, 'reload'>>({
    isLoading: true,
  });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    setState(previous => ({ ...previous, isLoading: true }));
    const next = await load().then(
      value => ({ value, isLoading: false }),
      (error: Error) => ({ error, isLoading: false }),
    );
    // Another one may have started, or the page may be gone.
    if (call === latest.current) {
      setState(next);
    }
  }, [load]);

  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);

  useEffect(() => {
    reload();
    return ignorePending;
  }, [reload, ignorePending]);

  return { ...state, reload };
}
