import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Loads something, and again for as long as it isn't done.
 *
 * @param get - Has to stay the same for as long as it gets the same thing.
 * @param isActive - Whether it can still change by itself.
 */
export function usePolled<T>(
  get: () => Promise<T>,
  isActive: (value: T) => boolean,
  pollMs: number,
) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState<Error>();
  const [isLoading, setIsLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const call = ++latest.current;
    const isLatest = () => call === latest.current;
    setIsLoading(true);
    try {
      const loaded = await get();
      if (isLatest()) {
        setValue(loaded);
        setError(undefined);
      }
    } catch (problem) {
      if (isLatest()) {
        setError(problem as Error);
      }
    } finally {
      if (isLatest()) {
        setIsLoading(false);
      }
    }
  }, [get]);

  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);
  useEffect(() => {
    load();
    return ignorePending;
  }, [load, ignorePending]);

  const hasActive = value !== undefined && isActive(value);
  useEffect(() => {
    if (!hasActive || isLoading) {
      return undefined;
    }
    const timer = setTimeout(load, pollMs);
    return () => clearTimeout(timer);
  }, [hasActive, isLoading, load, pollMs]);

  return { value, error, isLoading, load };
}
