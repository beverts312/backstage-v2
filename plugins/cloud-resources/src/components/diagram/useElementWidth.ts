import { useCallback, useState } from 'react';

/** The width of an element, which follows changes, and a ref to put on it. */
export function useElementWidth(initial: number) {
  const [width, setWidth] = useState(initial);
  const [observer] = useState(() =>
    typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(([entry]) => {
          // It is 0 while hidden, such as on another tab.
          if (entry.contentRect.width > 0) {
            setWidth(entry.contentRect.width);
          }
        }),
  );
  const ref = useCallback(
    (element: HTMLElement | null) => {
      observer?.disconnect();
      if (element) {
        observer?.observe(element);
      }
    },
    [observer],
  );
  return { ref, width };
}
