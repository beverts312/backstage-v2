import { useState } from 'react';

const STORAGE_KEY = 'places.list';
const HIDDEN = 'hidden';

function readIsShown(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== HIDDEN;
  } catch {
    return true;
  }
}

/** Whether to show the list beside a plan, as last chosen in this browser. */
export function useListChoice() {
  const [isShown, setIsShown] = useState(readIsShown);
  return {
    isShown,
    toggle: () => {
      const next = !isShown;
      setIsShown(next);
      try {
        localStorage.setItem(STORAGE_KEY, next ? 'shown' : HIDDEN);
      } catch {
        // It is then shown again next time.
      }
    },
  };
}
