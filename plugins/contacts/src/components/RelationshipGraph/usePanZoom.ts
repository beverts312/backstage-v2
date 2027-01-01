import {
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Box, Point } from '../../relationshipLayout';
import {
  MAX_SCALE,
  Size,
  View,
  clampView,
  fitView,
  followBox,
  revealBox,
  startView,
  zoomAt,
} from './view';

/** How far a pointer has to move, in pixels, to pan rather than click. */
const DRAG_THRESHOLD = 5;
const KEY_STEP = 60;
const ZOOM_STEP = 1.4;

const distance = ([a, b]: Point[]) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = ([a, b]: Point[]) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

/**
 * Pans by dragging and with the arrow keys, and zooms by pinching, with the
 * wheel while Ctrl or Cmd is held, and with + and -. Starts in the middle. A
 * plain wheel, or one finger up or down while the full height is in view,
 * scrolls the page as usual.
 */
export function usePanZoom(content: Size, size: Size) {
  // These two stay as they are when sizes change.
  const [state, setState] = useState<View | 'start' | 'fitted'>('start');
  const fitted = fitView(content, size);
  const resolve = (current: View | 'start' | 'fitted') => {
    if (current === 'fitted') {
      return fitted;
    }
    return current === 'start'
      ? startView(content, size)
      : clampView(current, content, size);
  };
  const view = resolve(state);
  const isFitted = view.scale <= fitted.scale;
  const fitsVertically = view.scale * content.height <= size.height;
  // Fingers scroll the page where there is nowhere to pan to.
  const touchAction = fitsVertically ? 'pan-y' : 'none';

  const svgRef = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const dragged = useRef(false);

  const update = (change: (current: View) => View) =>
    setState(current => change(resolve(current)));
  const panBy = (dx: number, dy: number) =>
    update(current =>
      clampView(
        { ...current, x: current.x + dx, y: current.y + dy },
        content,
        size,
      ),
    );
  const zoomBy = (
    factor: number,
    anchor: Point = { x: size.width / 2, y: size.height / 2 },
  ) => update(current => zoomAt(current, factor, anchor, content, size));
  const fit = () => setState('fitted');

  const pointOf = (event: { clientX: number; clientY: number }): Point => {
    const box = svgRef.current?.getBoundingClientRect();
    return {
      x: event.clientX - (box?.left ?? 0),
      y: event.clientY - (box?.top ?? 0),
    };
  };

  // React's own wheel listeners can't stop the browser from zooming the page.
  const onWheel = useRef<(event: WheelEvent) => void>();
  onWheel.current = event => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      zoomBy(
        Math.exp(-Math.max(-50, Math.min(50, pixels)) / 100),
        pointOf(event),
      );
    }
  };
  useEffect(() => {
    const svg = svgRef.current;
    const listener = (event: WheelEvent) => onWheel.current?.(event);
    svg?.addEventListener('wheel', listener, { passive: false });
    return () => svg?.removeEventListener('wheel', listener);
  }, []);

  const release = (event: PointerEvent) =>
    pointers.current.delete(event.pointerId);

  return {
    view,
    canZoomIn: view.scale < MAX_SCALE,
    canZoomOut: !isFitted,
    zoomIn: () => zoomBy(ZOOM_STEP),
    zoomOut: () => zoomBy(1 / ZOOM_STEP),
    fit,
    reveal: (box: Box) =>
      update(current => revealBox(current, box, content, size)),
    /** After a box has moved in the diagram, and others were added to it. */
    follow: (from: View, before: Box, after: Box, added: Box[]) =>
      setState(current =>
        // Whoever chose to see all of it still does.
        current === 'fitted'
          ? current
          : followBox(from, before, after, added, content, size),
      ),
    svgProps: {
      ref: svgRef,
      style: {
        touchAction: isFitted ? 'pan-x pan-y' : touchAction,
        cursor: isFitted ? undefined : 'grab',
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.ctrlKey || event.metaKey || event.altKey) {
          return;
        }
        const actions: Record<string, () => void> = {
          '+': () => zoomBy(ZOOM_STEP),
          '=': () => zoomBy(ZOOM_STEP),
          '-': () => zoomBy(1 / ZOOM_STEP),
          '0': fit,
          // With all of it in view there is nowhere to go: the page scrolls.
          ...(!isFitted && {
            ArrowLeft: () => panBy(KEY_STEP, 0),
            ArrowRight: () => panBy(-KEY_STEP, 0),
            ArrowUp: () => panBy(0, KEY_STEP),
            ArrowDown: () => panBy(0, -KEY_STEP),
          }),
        };
        if (actions[event.key]) {
          event.preventDefault();
          actions[event.key]();
        }
      },
      onPointerDown: (event: PointerEvent) => {
        if (event.button !== 0) {
          return;
        }
        if (pointers.current.size === 0) {
          dragged.current = false;
        }
        pointers.current.set(event.pointerId, pointOf(event));
      },
      onPointerMove: (event: PointerEvent) => {
        const from = pointers.current.get(event.pointerId);
        if (!from) {
          return;
        }
        const to = pointOf(event);
        if (!dragged.current && distance([from, to]) < DRAG_THRESHOLD) {
          return;
        }
        if (!dragged.current) {
          dragged.current = true;
          // From here on, moves outside the diagram count too.
          svgRef.current?.setPointerCapture?.(event.pointerId);
        }
        const before = [...pointers.current.values()];
        pointers.current.set(event.pointerId, to);
        const after = [...pointers.current.values()];
        if (after.length === 2) {
          const start = middle(before);
          const end = middle(after);
          panBy(end.x - start.x, end.y - start.y);
          zoomBy(distance(after) / (distance(before) || 1), end);
        } else if (after.length === 1) {
          panBy(to.x - from.x, to.y - from.y);
        }
      },
      onPointerUp: release,
      onPointerCancel: release,
      onPointerLeave: (event: PointerEvent) => {
        if (!dragged.current) {
          release(event);
        }
      },
      // The end of a drag isn't a click on what is under it.
      onClickCapture: (event: MouseEvent) => {
        if (dragged.current) {
          event.preventDefault();
          event.stopPropagation();
          dragged.current = false;
        }
      },
      // Links would otherwise be dragged out of the page.
      onDragStart: (event: MouseEvent) => event.preventDefault(),
    },
  };
}
