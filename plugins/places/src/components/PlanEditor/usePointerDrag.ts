import { Point } from '@beverts312/backstage-plugin-places-common';
import { PointerEvent as ReactPointerEvent, useEffect, useRef } from 'react';

type Client = Pick<PointerEvent, 'clientX' | 'clientY' | 'shiftKey'>;

/** How far a pointer has to move, in pixels, to drag rather than click. */
const DRAG_THRESHOLD = 5;

/**
 * Follows a pointer from where it went down, also off the element. A press that
 * hardly moves is a click, for which nothing is called.
 */
export function usePointerDrag() {
  const stop = useRef<() => void>();
  /** Right after a drag, when the browser may still send a click. */
  const hasJustDragged = useRef(false);
  useEffect(() => () => stop.current?.(), []);

  const start = (
    event: ReactPointerEvent,
    on: {
      move: (client: Client) => void;
      /** With `isDone` unless it was cancelled, such as by Escape or to scroll. */
      end: (isDone: boolean) => void;
    },
  ) => {
    if (event.button !== 0 || stop.current) {
      return;
    }
    const from: Point = { x: event.clientX, y: event.clientY };
    const { pointerId } = event;
    let isDragging = false;
    const isSame = (other: PointerEvent) => other.pointerId === pointerId;
    const onMove = (moved: PointerEvent) => {
      if (!isSame(moved)) {
        return;
      }
      isDragging =
        isDragging ||
        Math.hypot(moved.clientX - from.x, moved.clientY - from.y) >=
          DRAG_THRESHOLD;
      if (isDragging) {
        on.move(moved);
      }
    };
    const finish = (isDone: boolean) => (ended: PointerEvent) => {
      if (!isSame(ended)) {
        return;
      }
      stop.current?.();
      if (isDragging) {
        hasJustDragged.current = true;
        setTimeout(() => {
          hasJustDragged.current = false;
        });
        on.end(isDone);
      }
    };
    const onKeyDown = (pressed: KeyboardEvent) => {
      if (pressed.key === 'Escape' && isDragging) {
        // It only takes back the drag, and not also the selection.
        pressed.stopPropagation();
        stop.current?.();
        on.end(false);
      }
    };
    const onUp = finish(true);
    const onCancel = finish(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKeyDown, true);
    stop.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKeyDown, true);
      stop.current = undefined;
    };
  };
  return { start, hasJustDragged };
}
