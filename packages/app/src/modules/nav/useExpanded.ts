import { useState } from 'react';

const keyOf = (id: string) => `sidebar.${id}`;
const EXPANDED = 'expanded';

function readExpanded(id: string, defaultExpanded: boolean): boolean {
  try {
    const stored = localStorage.getItem(keyOf(id));
    return stored === null ? defaultExpanded : stored === EXPANDED;
  } catch {
    return defaultExpanded;
  }
}

/**
 * Whether a section is expanded, as last chosen in this browser. Not in Backstage's
 * storage API, as this app keeps that in the user settings backend.
 */
export function useExpanded(id: string, defaultExpanded: boolean) {
  const [expanded, setExpanded] = useState(() =>
    readExpanded(id, defaultExpanded),
  );
  return {
    expanded,
    toggle: () => {
      const next = !expanded;
      setExpanded(next);
      try {
        localStorage.setItem(keyOf(id), next ? EXPANDED : 'collapsed');
      } catch {
        // It then has its default again next time.
      }
    },
  };
}
