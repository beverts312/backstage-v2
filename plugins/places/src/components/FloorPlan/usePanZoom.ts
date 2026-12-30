import { Bounds, Point } from '@beverts312/backstage-plugin-places-common';
import {
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  PixelSize,
  View,
  centerOf,
  clampView,
  scaleOf,
  zoomAt,
} from './layout';

/** How far a pointer has to move, in pixels, to pan rather than click. */
const DRAG_THRESHOLD = 5;
const KEY_STEP = 60;

const distance = ([a, b]: Point[]) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = ([a, b]: Point[]) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

/**
 * Pans by dragging and with the arrow keys, and zooms by pinching, with the
 * wheel while Ctrl or Cmd is held, and with + and -. A plain wheel, or one
 * finger on a plan that isn't zoomed, scrolls the page as usual.
 */
export function usePanZoom(bounds: Bounds, size: PixelSize) {
  const [state, setState] = useState<View>({
    zoom: 1,
    center: centerOf(bounds),
  });
  // Again on each render, as the size and what is shown can change.
  const view = clampView(state, bounds, size);
  const scale = scaleOf(bounds, size, view.zoom);

  const svgRef = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const dragged = useRef(false);

  const update = (change: (current: View) => View) =>
    setState(current => change(clampView(current, bounds, size)));
  const panBy = (dx: number, dy: number) =>
    update(({ zoom, center }) => {
      const perPixel = 1 / scaleOf(bounds, size, zoom);
      return clampView(
        {
          zoom,
          center: { x: center.x - dx * perPixel, y: center.y - dy * perPixel },
        },
        bounds,
        size,
      );
    });
  const zoomBy = (
    factor: number,
    anchor: Point = { x: size.width / 2, y: size.height / 2 },
  ) => update(current => zoomAt(current, factor, anchor, bounds, size));
  const fit = () => setState({ zoom: 1, center: centerOf(bounds) });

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
    // Browsers ignore `touch-action` on some parts of an SVG, and would scroll the
    // page instead of letting something be dragged.
    const onTouchMove = (event: TouchEvent) => {
      const isDragged = (event.target as Element).closest('[data-draggable]');
      if (isDragged && event.cancelable) {
        event.preventDefault();
      }
    };
    svg?.addEventListener('wheel', listener, { passive: false });
    svg?.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      svg?.removeEventListener('wheel', listener);
      svg?.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  const release = (event: PointerEvent) =>
    pointers.current.delete(event.pointerId);

  return {
    view,
    scale,
    toPixels: ({ x, y }: Point): Point => ({
      x: size.width / 2 + (x - view.center.x) * scale,
      y: size.height / 2 + (y - view.center.y) * scale,
    }),
    /** The point of the floor under a pointer, unless that is off the plan. */
    toFloor: (event: { clientX: number; clientY: number }) => {
      const { x, y } = pointOf(event);
      return x < 0 || y < 0 || x > size.width || y > size.height
        ? undefined
        : {
            x: view.center.x + (x - size.width / 2) / scale,
            y: view.center.y + (y - size.height / 2) / scale,
          };
    },
    zoomBy,
    fit,
    /** Pans to a point, in pixels, if it is out of sight. */
    reveal: ({ x, y }: Point) => {
      if (x < 0 || y < 0 || x > size.width || y > size.height) {
        panBy(size.width / 2 - x, size.height / 2 - y);
      }
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const actions: Record<string, () => void> = {
        '+': () => zoomBy(1.5),
        '=': () => zoomBy(1.5),
        '-': () => zoomBy(1 / 1.5),
        '0': fit,
        // Without zoom there is nowhere to go, so the page scrolls.
        ...(view.zoom > 1 && {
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
    svgProps: {
      ref: svgRef,
      style: { touchAction: view.zoom > 1 ? 'none' : 'pan-x pan-y' },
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
          // From here on, moves outside the plan count too.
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
