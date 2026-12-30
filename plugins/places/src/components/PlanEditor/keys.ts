import { PlaceUnits } from '@beverts312/backstage-plugin-places-common';
import { KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';

/** What dragging snaps to, and how far an arrow key goes. */
export const GRID: Record<PlaceUnits, number> = { m: 0.1, ft: 0.5 };
/** How many times further it goes with Shift. */
const LARGE_STEP = 10;

export type EditKey =
  | { kind: 'move'; by: { x: number; y: number } }
  | { kind: 'delete' }
  | { kind: 'cancel' };

const DIRECTIONS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * What a key does to what is selected. Only with focus on that, on the plan or in
 * the list, so that arrow keys still work in fields and elsewhere.
 */
export function readKey(
  event: KeyboardEvent,
  units: PlaceUnits | undefined,
): EditKey | undefined {
  const { key, target } = event;
  if (
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    target instanceof HTMLInputElement
  ) {
    return undefined;
  }
  if (key === 'Escape') {
    return { kind: 'cancel' };
  }
  if (!(target as Element).closest('[aria-pressed="true"]')) {
    return undefined;
  }
  if (key === 'Delete' || key === 'Backspace') {
    return { kind: 'delete' };
  }
  const direction = DIRECTIONS[key];
  if (!direction) {
    return undefined;
  }
  const step = GRID[units ?? 'm'] * (event.shiftKey ? LARGE_STEP : 1);
  return {
    kind: 'move',
    by: { x: direction[0] * step, y: direction[1] * step },
  };
}

/** For the panel of what is selected. The innermost gets the focus. */
export const panelProps = {
  'data-panel': true,
  tabIndex: -1,
  style: { outline: 'none' },
} as const;

/**
 * Puts the focus somewhere after the next render, for when what had it goes away,
 * such as a button that was pressed.
 */
export function useFocusAfter() {
  const root = useRef<HTMLDivElement>(null);
  const [request, setRequest] = useState<{ selector: string }>();
  useEffect(() => {
    if (request) {
      const found = root.current?.querySelectorAll<HTMLElement | SVGElement>(
        request.selector,
      );
      // On a phone, the plan would otherwise scroll out of sight.
      found?.[found.length - 1]?.focus({ preventScroll: true });
    }
  }, [request]);
  return {
    root,
    focusPanel: useCallback(() => setRequest({ selector: '[data-panel]' }), []),
    /** The selected corner, wall, door or window on the plan. */
    focusPart: useCallback(
      () => setRequest({ selector: '[data-part="true"]' }),
      [],
    ),
  };
}
