import { useState } from 'react';

/** The same array for as long as it has the same things in it. */
export function useSameList<T>(list: T[]): T[] {
  const [kept, setKept] = useState(list);
  if (
    kept === list ||
    (kept.length === list.length && kept.every((entry, i) => entry === list[i]))
  ) {
    return kept;
  }
  setKept(list);
  return list;
}
