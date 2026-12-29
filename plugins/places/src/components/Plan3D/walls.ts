import {
  Opening,
  PlaceUnits,
  Point,
} from '@beverts312/backstage-plugin-places-common';
import { Floor3D, perMeter } from './model';

/** An upright rectangle on a line. */
export interface Panel {
  from: Point;
  to: Point;
  bottom: number;
  top: number;
}

export interface Walls {
  walls: Panel[];
  windows: Panel[];
  /** The openings of doors. There is nothing in them. */
  doors: Panel[];
}

/** In meters above the floor. The model doesn't say, so all are the same. */
const DOOR_TOP = 2.05;
const WINDOW_BOTTOM = 0.9;

/** How far off a wall an opening may be and still be in it, in units. */
const TOLERANCE = 0.01;

interface Stretch {
  start: number;
  end: number;
}

/** A line across the floor, and what is on it, by how far along it is. */
interface Line {
  origin: Point;
  direction: Point;
  walls: (Stretch & { height: number })[];
  openings: (Stretch & { type: Opening['type'] })[];
}

const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;

/** The line through two points, the same whichever comes first. */
function lineThrough(from: Point, to: Point) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const raw = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const isReversed = raw.x < -1e-9 || (Math.abs(raw.x) <= 1e-9 && raw.y < 0);
  const direction = isReversed ? { x: -raw.x, y: -raw.y } : raw;
  const offset = from.x * -direction.y + from.y * direction.x;
  return {
    direction,
    origin: { x: -direction.y * offset, y: direction.x * offset },
  };
}

const isSameLine = (
  line: Pick<Line, 'origin' | 'direction'>,
  other: Pick<Line, 'origin' | 'direction'>,
) =>
  Math.abs(dot(line.direction, other.direction)) > 1 - 1e-6 &&
  Math.hypot(line.origin.x - other.origin.x, line.origin.y - other.origin.y) <=
    TOLERANCE;

function stretchOn(line: Line, from: Point, to: Point): Stretch {
  const [a, b] = [dot(from, line.direction), dot(to, line.direction)];
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

/**
 * The walls of a floor. Where rooms share one, there is a single wall as high as
 * the highest of them, and a door or window in it is an opening for both.
 */
export function getWalls(
  { rooms, elevation, height: floorHeight }: Floor3D,
  units: PlaceUnits,
): Walls {
  const lines: Line[] = [];
  const findLine = (from: Point, to: Point) => {
    const line = lineThrough(from, to);
    return { line, found: lines.find(other => isSameLine(line, other)) };
  };
  for (const { outline = [], height = floorHeight } of rooms) {
    outline.forEach((from, i) => {
      const to = outline[(i + 1) % outline.length];
      if (from.x === to.x && from.y === to.y) {
        return;
      }
      const { line, found } = findLine(from, to);
      const wallLine = found ?? { ...line, walls: [], openings: [] };
      if (!found) {
        lines.push(wallLine);
      }
      wallLine.walls.push({ ...stretchOn(wallLine, from, to), height });
    });
  }
  for (const { type, from, to } of rooms.flatMap(
    ({ openings }) => openings ?? [],
  )) {
    const { found } = findLine(from, to);
    found?.openings.push({ type, ...stretchOn(found, from, to) });
  }

  const doorTop = DOOR_TOP * perMeter(units);
  const windowBottom = WINDOW_BOTTOM * perMeter(units);
  const result: Walls = { walls: [], windows: [], doors: [] };
  for (const line of lines) {
    const ends = [...line.walls, ...line.openings]
      .flatMap(({ start, end }) => [start, end])
      .sort((a, b) => a - b);
    // Stretches along which nothing changes.
    const parts: (Stretch & { height: number; type?: Opening['type'] })[] = [];
    for (let i = 0; i + 1 < ends.length; i++) {
      const [start, end] = [ends[i], ends[i + 1]];
      if (end - start < TOLERANCE / 10) {
        continue;
      }
      const middle = (start + end) / 2;
      const isHere = (stretch: Stretch) =>
        stretch.start < middle && middle < stretch.end;
      const heights = line.walls.filter(isHere).map(({ height }) => height);
      if (!heights.length) {
        continue;
      }
      const height = Math.max(...heights);
      const type = line.openings.find(isHere)?.type;
      const last = parts[parts.length - 1];
      if (
        last &&
        Math.abs(last.end - start) < TOLERANCE &&
        last.height === height &&
        last.type === type
      ) {
        last.end = end;
      } else {
        parts.push({ start, end, height, type });
      }
    }
    for (const { start, end, height, type } of parts) {
      const at = (along: number): Point => ({
        x: line.origin.x + line.direction.x * along,
        y: line.origin.y + line.direction.y * along,
      });
      const panel = (bottom: number, top: number): Panel[] =>
        top > bottom
          ? [
              {
                from: at(start),
                to: at(end),
                bottom: elevation + bottom,
                top: elevation + top,
              },
            ]
          : [];
      if (!type) {
        result.walls.push(...panel(0, height));
        continue;
      }
      const top = Math.min(doorTop, height);
      if (type === 'door') {
        result.doors.push(...panel(0, top));
      } else {
        // A window in a low wall is still a window.
        const bottom = Math.min(windowBottom, height * 0.4);
        result.walls.push(...panel(0, bottom));
        result.windows.push(...panel(bottom, top));
      }
      result.walls.push(...panel(top, height));
    }
  }
  return result;
}
