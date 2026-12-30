import { Point } from '@beverts312/backstage-plugin-places-common';
import { useEffect } from 'react';
import { PlanScene } from './PlanScene';

/** How far a pointer has to move, in pixels, to be more than a click. */
const DRAG_THRESHOLD = 5;
/** In radians per pixel. */
const TURN_SPEED = 0.008;

export type DragMode = 'turn' | 'move';

const distance = ([a, b]: Point[]) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = ([a, b]: Point[]) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

/**
 * Turns or moves by dragging, and does the other with the right button or Shift.
 * Two fingers move and zoom, and so does the wheel while Ctrl or Cmd is held. A
 * plain wheel, or one finger going up or down while turning, scrolls the page.
 */
export function useControls(
  scene: PlanScene | undefined,
  mode: { current: DragMode },
) {
  useEffect(() => {
    if (!scene) {
      return undefined;
    }
    const { canvas } = scene;
    const pointers = new Map<number, Point>();
    let isDragged = false;
    let isOther = false;

    const pointOf = (event: { clientX: number; clientY: number }): Point => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const release = (event: PointerEvent) => pointers.delete(event.pointerId);

    const listeners: {
      [K in keyof HTMLElementEventMap]?: (
        event: HTMLElementEventMap[K],
      ) => void;
    } = {
      pointerdown: event => {
        if (event.button !== 0 && event.button !== 2) {
          return;
        }
        if (!pointers.size) {
          isDragged = false;
          isOther = event.button === 2 || event.shiftKey;
        }
        pointers.set(event.pointerId, pointOf(event));
      },
      pointermove: event => {
        const from = pointers.get(event.pointerId);
        const to = pointOf(event);
        if (!from) {
          if (event.pointerType !== 'touch') {
            scene.hover(to);
          }
          return;
        }
        if (!isDragged) {
          if (distance([from, to]) < DRAG_THRESHOLD) {
            return;
          }
          isDragged = true;
          scene.hover();
          canvas.style.cursor = 'grabbing';
        }
        // From here on, moves outside of it count too.
        canvas.setPointerCapture(event.pointerId);
        const before = [...pointers.values()];
        pointers.set(event.pointerId, to);
        const after = [...pointers.values()];
        if (after.length === 2) {
          const [start, end] = [middle(before), middle(after)];
          scene.move(end.x - start.x, end.y - start.y);
          scene.zoom(distance(after) / (distance(before) || 1), end);
        } else if (after.length === 1) {
          const [dx, dy] = [to.x - from.x, to.y - from.y];
          if ((mode.current === 'move') === isOther) {
            scene.turn(-dx * TURN_SPEED, dy * TURN_SPEED);
          } else {
            scene.move(dx, dy);
          }
        }
      },
      pointerup: event => {
        release(event);
        if (isDragged) {
          canvas.style.cursor = 'grab';
        }
      },
      pointercancel: release,
      pointerleave: event => {
        if (!isDragged) {
          release(event);
        }
        scene.hover();
      },
      // The end of a drag isn't a click on what is under it.
      click: event => {
        if (isDragged) {
          return;
        }
        if (event.detail === 2) {
          scene.openSelected();
        } else {
          scene.select(pointOf(event));
        }
      },
      contextmenu: event => event.preventDefault(),
      wheel: event => {
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault();
          const pixels =
            event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
          scene.zoom(
            Math.exp(-Math.max(-50, Math.min(50, pixels)) / 100),
            pointOf(event),
          );
        }
      },
      // Two fingers are for the plan, also where one scrolls the page.
      touchstart: event => {
        if (event.touches.length > 1 && event.cancelable) {
          event.preventDefault();
        }
      },
    };
    const entries = Object.entries(listeners) as [string, EventListener][];
    for (const [type, listener] of entries) {
      canvas.addEventListener(type, listener, { passive: false });
    }
    return () => {
      for (const [type, listener] of entries) {
        canvas.removeEventListener(type, listener);
      }
    };
  }, [scene, mode]);
}
