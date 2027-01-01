import { Box, Point } from '../../relationshipLayout';

export interface Size {
  width: number;
  height: number;
}

/** A point of the diagram is drawn at `scale * point + offset`, in pixels. */
export interface View extends Point {
  scale: number;
}

/** The space around the diagram, in pixels. */
const MARGIN = 16;
export const MAX_SCALE = 2;
const START_SCALE = 0.85;

/** Shows the whole diagram, in its middle, and never larger than it is. */
export function fitView(content: Size, size: Size): View {
  const scale = Math.min(
    1,
    Math.max(1, size.width - 2 * MARGIN) / Math.max(1, content.width),
    Math.max(1, size.height - 2 * MARGIN) / Math.max(1, content.height),
  );
  return {
    scale,
    x: (size.width - scale * content.width) / 2,
    y: (size.height - scale * content.height) / 2,
  };
}

/** Shows the middle at a size to read, and as much around it as fits. */
export function startView(content: Size, size: Size): View {
  const scale = Math.max(START_SCALE, fitView(content, size).scale);
  return {
    scale,
    x: (size.width - scale * content.width) / 2,
    y: (size.height - scale * content.height) / 2,
  };
}

const clampOffset = (offset: number, content: number, size: number) =>
  content + 2 * MARGIN <= size
    ? (size - content) / 2
    : Math.min(MARGIN, Math.max(size - content - MARGIN, offset));

/** The nearest view that is not too far in or out, or beside the diagram. */
export function clampView(view: View, content: Size, size: Size): View {
  const scale = Math.min(
    MAX_SCALE,
    Math.max(fitView(content, size).scale, view.scale),
  );
  return {
    scale,
    x: clampOffset(view.x, scale * content.width, size.width),
    y: clampOffset(view.y, scale * content.height, size.height),
  };
}

/** Zooms, with what is at the anchor (in pixels) staying there. */
export function zoomAt(
  view: View,
  factor: number,
  anchor: Point,
  content: Size,
  size: Size,
): View {
  const { scale } = clampView(
    { ...view, scale: view.scale * factor },
    content,
    size,
  );
  const ratio = scale / view.scale;
  return clampView(
    {
      scale,
      x: anchor.x - (anchor.x - view.x) * ratio,
      y: anchor.y - (anchor.y - view.y) * ratio,
    },
    content,
    size,
  );
}

/** Pans as little as it takes to have a box in view. */
export function revealBox(
  view: View,
  box: Box,
  content: Size,
  size: Size,
): View {
  const shift = (start: number, length: number, available: number) => {
    if (start < MARGIN || length > available - 2 * MARGIN) {
      return MARGIN - start;
    }
    return Math.min(0, available - MARGIN - (start + length));
  };
  const { scale } = view;
  return clampView(
    {
      scale,
      x: view.x + shift(view.x + scale * box.x, scale * box.width, size.width),
      y:
        view.y + shift(view.y + scale * box.y, scale * box.height, size.height),
    },
    content,
    size,
  );
}

/**
 * Has a box that moved in the diagram stay where it is on the screen, and pans
 * as little as it takes to have those that were added in view too. If not all
 * of them fit, the box itself goes first.
 */
export function followBox(
  view: View,
  before: Box,
  after: Box,
  added: Box[],
  content: Size,
  size: Size,
): View {
  const followed = clampView(
    {
      scale: view.scale,
      x: view.x + view.scale * (before.x - after.x),
      y: view.y + view.scale * (before.y - after.y),
    },
    content,
    size,
  );
  const all = [after, ...added];
  const x = Math.min(...all.map(box => box.x));
  const y = Math.min(...all.map(box => box.y));
  const around = {
    x,
    y,
    width: Math.max(...all.map(box => box.x + box.width)) - x,
    height: Math.max(...all.map(box => box.y + box.height)) - y,
  };
  return revealBox(
    revealBox(followed, around, content, size),
    after,
    content,
    size,
  );
}
