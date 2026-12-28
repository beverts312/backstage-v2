import { useEffect, useState } from 'react';

export interface Loaded<T> {
  /** While loading something else, what there was before. */
  value?: T;
  error?: Error;
  isLoading: boolean;
}

/** What `load` gives. Loads again when it changes, so it must be stable. */
export function useLoad<T>(load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<Loaded<T>>({ isLoading: true });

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
  }, [load]);

  return state;
}
