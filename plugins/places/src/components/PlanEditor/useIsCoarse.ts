import { useEffect, useState } from 'react';

const getQuery = () => window.matchMedia?.('(pointer: coarse)');

/** Whether the main pointer is a finger, which needs larger things to hit. */
export function useIsCoarse(): boolean {
  const [isCoarse, setIsCoarse] = useState(() => getQuery()?.matches ?? false);
  useEffect(() => {
    const query = getQuery();
    const onChange = () => setIsCoarse(query?.matches ?? false);
    query?.addEventListener?.('change', onChange);
    return () => query?.removeEventListener?.('change', onChange);
  }, []);
  return isCoarse;
}
