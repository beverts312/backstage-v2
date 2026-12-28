import { useCallback, useEffect, useState } from 'react';

export interface Loaded<T> {
  /** While loading something else, what there was before. */
  value?: T;
  error?: Error;
  isLoading: boolean;
}

/** With a function to load the same again. */
export type Reloadable<T> = Loaded<T> & { reload: () => void };

/** What `load` gives. Loads again when it changes, so it must be stable. */
export function useLoad<T>(load: () => Promise<T>): Reloadable<T> {
  const [state, setState] = useState<Loaded<T>>({ isLoading: true });
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt(value => value + 1), []);

  useEffect(() => {
    let isCurrent = true;
    setState(({ value }) => ({ value, isLoading: true }));
    load().then(
      value => isCurrent && setState({ value, isLoading: false }),
      error => isCurrent && setState({ error, isLoading: false }),
    );
    return () => {
      isCurrent = false;
    };
  }, [load, attempt]);

  return { ...state, reload };
}
