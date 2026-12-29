import {
  PlanLayerData,
  PlanMark,
} from '@beverts312/backstage-plugin-places-react';
import {
  Box,
  LINE_HEIGHT,
  MARKER,
  PixelSize,
  overlaps,
} from '../FloorPlan/layout';
import { Orbit, project } from './camera';
import { Label, Placed, Surface } from './model';
import { Picked, isCovered, markerAt } from './pick';

/** Text to show if there is space for it. */
export interface WantedLabel {
  key: string;
  /** Different ways to say it, the best first. They may have several lines. */
  texts: string[];
  /** Its middle. */
  x: number;
  y: number;
  /** Whether it must not hide markers, as it is about one of them. */
  avoidsMarkers?: boolean;
}

export interface ArrangedLabel extends Box {
  key: string;
  text: string;
}

export interface LabelInput {
  labels: Label[];
  /** The items with a marker. */
  placed: Placed[];
  surfaces: Surface[];
  /** How many items are in rooms that don't show them. */
  counts: Map<string, number>;
  layer?: PlanLayerData;
  active?: Picked;
  /** Refs of the rooms and items that are pointed out. */
  highlighted: string[];
  orbit: Orbit;
  size: PixelSize;
}

const joined = (separator: string, ...parts: (string | undefined)[]) =>
  parts.filter(Boolean).join(separator);

/** How much what a layer says matters. A neutral state is nothing to look at. */
const weightOf = (mark?: PlanMark) => {
  if (!mark?.value) {
    return 0;
  }
  return mark.tone === 'neutral' ? 1 : 2;
};

/** What to write on the view, the most important first. */
export function getWantedLabels(input: LabelInput): WantedLabel[] {
  const { labels, placed, surfaces, counts, layer, active, highlighted } =
    input;
  const { orbit, size } = input;

  const activeItem = active?.type === 'item' ? active.placed : undefined;
  const nameOfActive = (entry: Placed): WantedLabel => {
    const { x, y } = markerAt(entry.position, orbit, size, MARKER);
    const value = layer?.items?.[entry.item.ref]?.value;
    return {
      key: 'item',
      texts: [joined(' ', entry.item.title, value)],
      x,
      y: y - MARKER / 2 - 10,
    };
  };

  const isPointedOut = (room?: string) =>
    room !== undefined &&
    (highlighted.includes(room) ||
      (active?.type === 'room' && active.ref === room));
  const rooms = labels
    .map(label => ({
      ...label,
      at: project(label.position, orbit, size),
      mark: label.room ? layer?.rooms?.[label.room] : undefined,
    }))
    // Text is above everything, so on a floor above it would seem to be of that.
    .filter(
      ({ at, position }) =>
        at.depth > 0 && !isCovered(position, orbit, surfaces),
    )
    .sort(
      (a, b) =>
        Number(isPointedOut(b.room)) - Number(isPointedOut(a.room)) ||
        weightOf(b.mark) - weightOf(a.mark) ||
        a.at.depth - b.at.depth,
    )
    .map(({ room, text, mark, at }): WantedLabel => {
      const value = mark?.value;
      const count = counts.get(room ?? '');
      const items = count ? `${count} items` : undefined;
      return {
        key: `room ${room ?? text}`,
        texts: value
          ? [
              ...(items ? [`${text}\n${value} · ${items}`] : []),
              `${text}\n${value}`,
              // Never without it, as the color would then have no number.
              value,
            ]
          : [joined(' · ', text, items)],
        x: at.x,
        y: at.y,
      };
    });

  const values = placed
    .flatMap(entry => {
      const value = layer?.items?.[entry.item.ref]?.value;
      const at = project(entry.position, orbit, size);
      const isInView =
        at.depth > 0 &&
        at.x > 0 &&
        at.y > 0 &&
        at.x < size.width &&
        at.y < size.height;
      return value && isInView && entry.key !== activeItem?.key
        ? [{ entry, value, at }]
        : [];
    })
    .filter(({ entry }) => !isCovered(entry.position, orbit, surfaces))
    .sort((a, b) => a.at.depth - b.at.depth)
    .map(
      ({ entry, value, at }): WantedLabel => ({
        key: `item ${entry.key}`,
        texts: [value],
        x: at.x,
        // Below what it is about, as in 2D.
        y: at.y + LINE_HEIGHT / 2 + 1,
        avoidsMarkers: true,
      }),
    );

  return [
    ...(activeItem ? [nameOfActive(activeItem)] : []),
    ...rooms,
    ...values,
  ];
}

/** Those there is space for, each as the first of its texts that fits. */
export function arrangeLabels(
  wanted: WantedLabel[],
  options: {
    /** Where the markers are. */
    markers: Box[];
    size: PixelSize;
    widthOf: (text: string) => number;
  },
): ArrangedLabel[] {
  const { markers, size, widthOf } = options;
  const arranged: ArrangedLabel[] = [];
  for (const { key, texts, x, y, avoidsMarkers } of wanted) {
    for (const text of texts) {
      const width = widthOf(text);
      const height = LINE_HEIGHT * text.split('\n').length;
      const box = { x: x - width / 2, y: y - height / 2, width, height };
      const isInView =
        box.x + width > 0 &&
        box.y + height > 0 &&
        box.x < size.width &&
        box.y < size.height;
      if (
        isInView &&
        !arranged.some(other => overlaps(box, other)) &&
        !(avoidsMarkers && markers.some(marker => overlaps(box, marker)))
      ) {
        arranged.push({ key, text, ...box });
        break;
      }
    }
  }
  return arranged;
}
