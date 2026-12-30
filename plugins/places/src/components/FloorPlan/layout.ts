import {
  Bounds,
  Point,
  isPointInPolygon,
} from '@beverts312/backstage-plugin-places-common';

/*
 * Everything is drawn in pixels rather than with a viewBox, so that text and
 * icons stay the same size however large the building is or far it is zoomed.
 */

export interface PixelSize {
  width: number;
  height: number;
}

/** How far the plan is zoomed in, and the point of the floor in the middle. */
export interface View {
  /** 1 shows everything. */
  zoom: number;
  center: Point;
}

/** A box in pixels, from its top left corner. */
export interface Box extends Point, PixelSize {}

export const MAX_ZOOM = 12;
/** Room around the plan for the markers of items at its edge, and their names. */
export const MARGIN = 32;
/** The diameter of an item's marker. */
export const MARKER = 28;
export const LINE_HEIGHT = 16;

const MIN_HEIGHT = 200;
const MAX_HEIGHT = 560;
/** The least for a plan that fills the window, such as on a laptop. */
const MIN_FILL_HEIGHT = 400;
/**
 * How much shorter such a plan is than the window, so that it fits with its controls once
 * the page is scrolled past the header.
 */
const AROUND_PLAN = 328;
/** The same in full screen, where there is no header. */
const AROUND_PLAN_FULL_SCREEN = 288;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** About how wide text is. It is only used to tell what fits. */
export const textWidth = (text: string) => text.length * 6.8;

export const centerOf = ({ x, y, width, depth }: Bounds): Point => ({
  x: x + width / 2,
  y: y + depth / 2,
});

/** The height that suits a plan of this shape at this width. */
export function heightFor(bounds: Bounds, width: number): number {
  const ratio = bounds.width > 0 ? bounds.depth / bounds.width : 1;
  return clamp(
    ratio * (width - 2 * MARGIN) + 2 * MARGIN,
    MIN_HEIGHT,
    MAX_HEIGHT,
  );
}

/** The height with which a plan fills the window, but isn't much taller than wide. */
export function fillHeightFor(width: number, windowHeight: number): number {
  return Math.round(
    Math.min(
      Math.max(windowHeight - AROUND_PLAN, MIN_FILL_HEIGHT),
      Math.max(width * 1.25, MIN_HEIGHT),
    ),
  );
}

/** The height with which a plan fills the screen, whatever its width. */
export function fullScreenHeightFor(windowHeight: number): number {
  return Math.max(windowHeight - AROUND_PLAN_FULL_SCREEN, MIN_FILL_HEIGHT);
}

/** Pixels per unit. */
export function scaleOf(bounds: Bounds, size: PixelSize, zoom: number): number {
  const fit = Math.min(
    (size.width - 2 * MARGIN) / (bounds.width || 1),
    (size.height - 2 * MARGIN) / (bounds.depth || 1),
  );
  return Math.max(fit, 0.001) * zoom;
}

/** Keeps the zoom in range and the plan in sight. */
export function clampView(view: View, bounds: Bounds, size: PixelSize): View {
  const zoom = clamp(view.zoom, 1, MAX_ZOOM);
  const scale = scaleOf(bounds, size, zoom);
  const axis = (value: number, start: number, length: number, px: number) => {
    const spare = (length * scale + 2 * MARGIN - px) / 2 / scale;
    const middle = start + length / 2;
    return spare <= 0 ? middle : clamp(value, middle - spare, middle + spare);
  };
  return {
    zoom,
    center: {
      x: axis(view.center.x, bounds.x, bounds.width, size.width),
      y: axis(view.center.y, bounds.y, bounds.depth, size.height),
    },
  };
}

/** Zooms by a factor, with the point under `anchor`, in pixels, kept there. */
export function zoomAt(
  view: View,
  factor: number,
  anchor: Point,
  bounds: Bounds,
  size: PixelSize,
): View {
  const zoom = clamp(view.zoom * factor, 1, MAX_ZOOM);
  const before = scaleOf(bounds, size, view.zoom);
  const after = scaleOf(bounds, size, zoom);
  const shift = 1 / before - 1 / after;
  return clampView(
    {
      zoom,
      center: {
        x: view.center.x + (anchor.x - size.width / 2) * shift,
        y: view.center.y + (anchor.y - size.height / 2) * shift,
      },
    },
    bounds,
    size,
  );
}

/**
 * Moves markers that would overlap to the nearest free place, so that each can
 * be clicked. A marker with nothing near it stays where it is. Others stay
 * inside `within` for as long as there is room.
 */
export function spreadMarkers(points: Point[], within?: Box): Point[] {
  const distance = MARKER + 2;
  // More rings than this reach across any plan.
  const maxRings = within
    ? Math.ceil(Math.hypot(within.width, within.height) / distance)
    : 0;
  const isWithin = ({ x, y }: Point) =>
    !within ||
    (x >= within.x &&
      y >= within.y &&
      x <= within.x + within.width &&
      y <= within.y + within.height);
  const placed: Point[] = [];
  const isFree = (p: Point) =>
    placed.every(
      other => Math.hypot(p.x - other.x, p.y - other.y) >= distance - 0.01,
    );
  for (const point of points) {
    let place: Point | undefined = isFree(point) ? point : undefined;
    // Ever wider rings around it. If all of `within` is full, any place will do.
    for (let ring = 1; !place; ring++) {
      const steps = ring * 6;
      for (let step = 0; step < steps && !place; step++) {
        const angle = (step / steps) * 2 * Math.PI;
        const candidate = {
          x: point.x + Math.cos(angle) * ring * distance,
          y: point.y + Math.sin(angle) * ring * distance,
        };
        const isAllowed = ring > maxRings || isWithin(candidate);
        place = isAllowed && isFree(candidate) ? candidate : undefined;
      }
    }
    placed.push(place);
  }
  return placed;
}

export const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/** The stretches of a horizontal line that are in a polygon. */
export function stretchesAt(y: number, polygon: Point[]): [number, number][] {
  const crossings = polygon
    .flatMap((a, i) => {
      const b = polygon[(i + 1) % polygon.length];
      return a.y > y !== b.y > y
        ? [a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)]
        : [];
    })
    .sort((a, b) => a - b);
  const stretches: [number, number][] = [];
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    stretches.push([crossings[i], crossings[i + 1]]);
  }
  return stretches;
}

/**
 * Where to write a room's name: as far up and left in the room as it fits. If
 * it doesn't, it goes where there is most room, and `width` is less than asked
 * for. Everything is in pixels.
 */
export function placeLabel(outline: Point[], width: number): Box | undefined {
  const padding = 6;
  const ys = outline.map(({ y }) => y);
  let best: Box | undefined;
  for (
    let y = Math.min(...ys) + padding;
    y + LINE_HEIGHT + padding <= Math.max(...ys);
    y += LINE_HEIGHT / 2
  ) {
    const bottoms = stretchesAt(y + LINE_HEIGHT, outline);
    for (const [topStart, topEnd] of stretchesAt(y, outline)) {
      for (const [bottomStart, bottomEnd] of bottoms) {
        const start = Math.max(topStart, bottomStart) + padding;
        const available = Math.min(topEnd, bottomEnd) - padding - start;
        if (available > (best?.width ?? 0)) {
          best = {
            x: start,
            y,
            width: Math.min(width, available),
            height: LINE_HEIGHT,
          };
          if (available >= width) {
            return best;
          }
        }
      }
    }
  }
  return best;
}

/** Text that fits a width, shortened if need be, or nothing if too short. */
export function fitText(text: string, width: number): string {
  const length = Math.floor((width + 0.01) / textWidth('x'));
  if (text.length <= length) {
    return text;
  }
  return length < 4 ? '' : `${text.slice(0, length - 1).trimEnd()}…`;
}

/**
 * The leaf and swing of a door, as an SVG path. It hangs on `from` and opens
 * into the room.
 */
export function doorPath(from: Point, to: Point, outline: Point[]): string {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const length = Math.hypot(dx, dy);
  const middle = { x: from.x + dx / 2, y: from.y + dy / 2 };
  const probe = {
    x: middle.x - dy / length,
    y: middle.y + dx / length,
  };
  const side = isPointInPolygon(probe, outline) ? 1 : -1;
  const open = { x: from.x - dy * side, y: from.y + dx * side };
  return [
    `M ${from.x} ${from.y}`,
    `L ${open.x} ${open.y}`,
    `A ${length} ${length} 0 0 ${side === 1 ? 0 : 1} ${to.x} ${to.y}`,
  ].join(' ');
}
