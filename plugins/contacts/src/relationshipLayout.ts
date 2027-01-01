import {
  RELATIONSHIP_INVERSES,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';
import { RelationshipGraph } from './relationshipGraph';

export interface Point {
  x: number;
  y: number;
}

export interface Box extends Point {
  width: number;
  height: number;
}

export interface EdgeLayout {
  /** The `d` of an SVG path, from `from` to `to`. */
  path: string;
  /** The middle of the label. */
  label: Point;
}

export interface RelationshipLayout {
  width: number;
  height: number;
  /** By the id of the person. */
  boxes: Map<string, Box>;
  /** In the order of the edges of the graph. */
  edges: EdgeLayout[];
}

export const NODE_WIDTH = 200;
export const NODE_HEIGHT = 40;
/** As many characters of a label as are drawn. */
export const MAX_LABEL_LENGTH = 24;

const LABEL_HEIGHT = 16;
/** Between generations, with room for labels. */
const ROW_GAP = 90;
/** Between families in the same column. */
const STACK_GAP = 24;
/** Between columns, with room for lines to go up and down, and for labels. */
const COLUMN_GAP = 190;
/** The part of it for the lines that go up and down. */
const CHANNELS_WIDTH = 56;
/** A column that would be higher is split. */
const MAX_COLUMN_HEIGHT = 560;
/** How far from a box a line goes around it. */
const LANE = STACK_GAP / 2;
const CORNER = 8;
const MARGIN = 16;
const SWEEPS = 12;

/** From near to far, which is how those in the same row are next to each other. */
export const FAMILY: RelationshipType[] = [
  'spouse',
  'parent',
  'child',
  'sibling',
  'cousin',
];
/** Which one counts if someone is several of them. */
const OTHERS: RelationshipType[] = [
  'friend',
  'colleague',
  'service-provider',
  'client',
  'other',
];
const ON_THE_RIGHT: RelationshipType[] = [
  'colleague',
  'service-provider',
  'client',
];

type Direction = -1 | 1;

interface Link {
  /** What the other one is. */
  types: RelationshipType[];
  other: string;
}
type Links = Map<string, Link[]>;

/** People who are related, directly or through each other. */
interface Family {
  /** From near to far from the anchor, which is the first one. */
  members: string[];
  /** The middle of each, relative to the anchor. */
  positions: Map<string, Point>;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A family of someone whom a family that is nearer to the user knows. */
interface Acquaintance {
  family: Family;
  side: Direction;
  /** How many families away it is. */
  depth: number;
  /** Who knows its anchor. */
  through: string;
}

/** A column. They go up from left to right, and the user's family is in 0. */
interface Band {
  left: number;
  right: number;
  members: string[];
}

const isAny = (link: Link, types: RelationshipType[]) =>
  link.types.some(type => types.includes(type));
const isFamily = (link: Link) => isAny(link, FAMILY);
const closenessOf = (link: Link) =>
  FAMILY.findIndex(type => link.types.includes(type));
const rankOf = (link: Link) =>
  OTHERS.findIndex(type => link.types.includes(type));

/** How many generations further down the other one is. */
const generationsTo = ({ types }: Link) => {
  if (types.includes('parent')) {
    return -1;
  }
  return types.includes('child') ? 1 : 0;
};

/** An estimate, as there is nothing to measure it with yet. */
const labelWidth = (label: string) =>
  Math.min(MAX_LABEL_LENGTH, label.length) * 6.5;

const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const pointAt = ([a, b, c, d]: Point[], t: number): Point => {
  const s = 1 - t;
  const at = (axis: 'x' | 'y') =>
    s * s * s * a[axis] +
    3 * s * s * t * b[axis] +
    3 * s * t * t * c[axis] +
    t * t * t * d[axis];
  return { x: at('x'), y: at('y') };
};

const curveOf = (points: Point[]) => {
  const [start, ...rest] = points.map(({ x, y }) => `${x} ${y}`);
  return `M ${start} C ${rest.join(', ')}`;
};

/**
 * Puts the user (the first node) in the middle, with their family above, below
 * and beside them, friends and others on the left, and colleagues,
 * service providers and clients on the right.
 * Whom those know is further out on the same side, each with their own family.
 */
export function layoutRelationships({
  nodes,
  edges,
}: RelationshipGraph): RelationshipLayout {
  const links: Links = new Map(nodes.map(({ id }) => [id, []]));
  for (const { from, to, types } of edges) {
    links.get(from)!.push({ other: to, types });
    links.get(to)!.push({
      other: from,
      types: types.map(type => RELATIONSHIP_INVERSES[type]),
    });
  }

  // Neighbors in a row have their label between them.
  const gap = Math.max(
    64,
    ...edges
      .filter(({ types }) => isAny({ types, other: '' }, FAMILY))
      .map(({ label }) => labelWidth(label) + 32),
  );
  const own = layoutFamily(nodes[0].id, links, gap);
  const { centers, bands, bandOf, familyOf } = placeFamilies(
    own,
    findAcquaintances(own, links, gap),
  );
  const routes = routeEdges(edges, { centers, bands, bandOf, familyOf });
  const labels = placeLabels(edges, routes, [...centers.values()]);

  // As much on each side of the user, so that they are in the middle.
  const reachOf = (axis: 'x' | 'y', node: number) =>
    MARGIN +
    Math.max(
      ...[...centers.values()].map(center => Math.abs(center[axis]) + node),
      ...routes.flatMap(route => route.points.map(p => Math.abs(p[axis]))),
      ...labels.map(
        (label, index) =>
          Math.abs(label[axis]) +
          (axis === 'x' ? labelWidth(edges[index].label) : LABEL_HEIGHT) / 2,
      ),
    );
  const middle = {
    x: reachOf('x', NODE_WIDTH / 2),
    y: reachOf('y', NODE_HEIGHT / 2),
  };
  const move = ({ x, y }: Point) => ({ x: x + middle.x, y: y + middle.y });
  return {
    width: 2 * middle.x,
    height: 2 * middle.y,
    boxes: new Map(
      [...centers].map(([id, center]) => {
        const { x, y } = move(center);
        return [
          id,
          {
            x: x - NODE_WIDTH / 2,
            y: y - NODE_HEIGHT / 2,
            width: NODE_WIDTH,
            height: NODE_HEIGHT,
          },
        ];
      }),
    ),
    edges: routes.map(({ points, isCurve }, index) => ({
      path: (isCurve ? curveOf : linesOf)(points.map(move)),
      label: move(labels[index]),
    })),
  };
}

/**
 * Positions that are in order and don't overlap, as near as possible to the
 * desired ones.
 */
function spread(
  items: { desired: number; before: number; after: number }[],
  gap: number,
): number[] {
  // Without the sizes, positions only have to not go down.
  const offsets: number[] = [];
  items.forEach((item, i) =>
    offsets.push(
      i === 0 ? 0 : offsets[i - 1] + items[i - 1].after + gap + item.before,
    ),
  );
  const blocks: { sum: number; count: number }[] = [];
  items.forEach(({ desired }, i) => {
    let block = { sum: desired - offsets[i], count: 1 };
    let last = blocks.at(-1);
    while (last && last.sum / last.count > block.sum / block.count) {
      block = { sum: last.sum + block.sum, count: last.count + block.count };
      blocks.pop();
      last = blocks.at(-1);
    }
    blocks.push(block);
  });
  return blocks
    .flatMap(({ sum, count }) => Array<number>(count).fill(sum / count))
    .map((position, i) => position + offsets[i]);
}

/** A family as rows of generations, with its anchor at 0, 0. */
function layoutFamily(
  anchor: string,
  links: Links,
  gap: number,
  /** Where to put those beside the anchor, or on both sides. */
  outward?: Direction,
): Family {
  const { rowOf, rows } = findGenerations(anchor, links, outward);
  const pitch = NODE_WIDTH + gap;

  // Couples stay together.
  const unitsOf = (row: string[]) => {
    const units: string[][] = [];
    const seen = new Set<string>();
    for (const start of row) {
      if (!seen.has(start)) {
        const unit = new Set([start]);
        for (const id of unit) {
          links
            .get(id)!
            .filter(l => l.types.includes('spouse') && row.includes(l.other))
            .forEach(l => unit.add(l.other));
        }
        unit.forEach(id => seen.add(id));
        units.push(row.filter(id => unit.has(id)));
      }
    }
    return units;
  };
  const generations = [...rows.keys()].sort(
    (a, b) => Math.abs(a) - Math.abs(b) || a - b,
  );
  const unitsByRow = new Map(
    generations.map(row => [row, unitsOf(rows.get(row)!)]),
  );

  const xs = new Map<string, number>();
  for (const row of generations) {
    const ids = unitsByRow.get(row)!.flat();
    const middle = row === 0 ? ids.indexOf(anchor) : (ids.length - 1) / 2;
    ids.forEach((id, index) => xs.set(id, (index - middle) * pitch));
  }

  const relatives = [...rowOf.keys()].flatMap(id =>
    links
      .get(id)!
      .filter(isFamily)
      .map(({ other }) => [id, other]),
  );
  const lengthOfLines = () =>
    relatives.reduce(
      (sum, [a, b]) => sum + Math.abs(xs.get(a)! - xs.get(b)!),
      0,
    );

  // Moves everyone to below or above their relatives, and keeps the best try.
  let best = new Map(xs);
  let bestLength = lengthOfLines();
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const order = sweep % 2 ? [...generations].reverse() : generations;
    for (const row of order) {
      const half = (unit: string[]) => ((unit.length - 1) * pitch) / 2;
      const units = unitsByRow
        .get(row)!
        .map(unit => {
          const wishes = unit.flatMap((id, index) =>
            links
              .get(id)!
              .filter(l => isFamily(l) && rowOf.get(l.other) !== row)
              .map(l => xs.get(l.other)! - (index * pitch - half(unit))),
          );
          return {
            unit,
            desired: wishes.length
              ? mean(wishes)
              : mean(unit.map(id => xs.get(id)!)),
            before: half(unit) + NODE_WIDTH / 2,
            after: half(unit) + NODE_WIDTH / 2,
          };
        })
        .sort((a, b) => a.desired - b.desired);
      unitsByRow.set(
        row,
        units.map(({ unit }) => unit),
      );
      spread(units, gap).forEach((x, i) => {
        const { unit } = units[i];
        unit.forEach((id, index) => xs.set(id, x + index * pitch - half(unit)));
      });
    }
    const length = lengthOfLines();
    if (length < bestLength - 0.5) {
      best = new Map(xs);
      bestLength = length;
    }
  }

  const positions = new Map(
    [...rowOf].map(([id, row]) => [
      id,
      {
        x: best.get(id)! - best.get(anchor)!,
        y: row * (NODE_HEIGHT + ROW_GAP),
      },
    ]),
  );
  const all = [...positions.values()];
  return {
    members: [...rowOf.keys()],
    positions,
    left: Math.min(...all.map(({ x }) => x)) - NODE_WIDTH / 2,
    right: Math.max(...all.map(({ x }) => x)) + NODE_WIDTH / 2,
    top: Math.min(...all.map(({ y }) => y)) - NODE_HEIGHT / 2,
    bottom: Math.max(...all.map(({ y }) => y)) + NODE_HEIGHT / 2,
  };
}

/** Who is in which row, and a first order in each. */
function findGenerations(anchor: string, links: Links, outward?: Direction) {
  const rowOf = new Map([[anchor, 0]]);
  const rows = new Map([[0, [anchor]]]);
  /** On which side of the anchor they are, so that in-laws stay together. */
  const leanings = new Map<string, Direction | undefined>([[anchor, outward]]);

  // A `Map` also goes over what is added meanwhile, so this is breadth-first.
  for (const [id, row] of rowOf) {
    const leaning = leanings.get(id);
    const relatives = links
      .get(id)!
      .filter(isFamily)
      .sort((a, b) => closenessOf(a) - closenessOf(b));
    let hasSpouse = false;
    for (const link of relatives) {
      const { other } = link;
      const isSpouse = link.types.includes('spouse');
      if (!rowOf.has(other)) {
        const otherRow = row + generationsTo(link);
        const ids = rows.get(otherRow) ?? [];
        rows.set(otherRow, ids);
        rowOf.set(other, otherRow);

        const index = ids.indexOf(id);
        let side = leaning;
        if (index < 0) {
          ids.splice(leaning === -1 ? 0 : ids.length, 0, other);
        } else if (isSpouse) {
          side = leaning ?? 1;
          // A second one goes on the other side.
          const isAfter = side === 1 ? !hasSpouse : hasSpouse;
          ids.splice(isAfter ? index + 1 : index, 0, other);
        } else {
          side ??= index <= ids.length - 1 - index ? -1 : 1;
          ids.splice(side === -1 ? 0 : ids.length, 0, other);
        }
        leanings.set(other, side);
      }
      hasSpouse ||= isSpouse;
    }
  }
  return { rowOf, rows };
}

/** The families around the user's, from near to far. */
function findAcquaintances(own: Family, links: Links, gap: number) {
  const found: Acquaintance[] = [];
  const seen = new Set(own.members);
  const visit = (family: Family, depth: number, ownSide?: Direction) => {
    for (const through of family.members) {
      const known = links
        .get(through)!
        .filter(link => !isFamily(link))
        .sort((a, b) => rankOf(a) - rankOf(b));
      for (const link of known) {
        if (!seen.has(link.other)) {
          const side =
            ownSide ?? (ON_THE_RIGHT.includes(OTHERS[rankOf(link)]) ? 1 : -1);
          const other = layoutFamily(link.other, links, gap, side);
          other.members.forEach(id => seen.add(id));
          found.push({ family: other, side, depth, through });
        }
      }
    }
  };
  visit(own, 1);
  // Also goes over what is added meanwhile.
  for (const { family, depth, side } of found) {
    visit(family, depth + 1, side);
  }
  return found;
}

interface Placement {
  /** The middle of each person, with the user at 0, 0. */
  centers: Map<string, Point>;
  bands: Map<number, Band>;
  bandOf: Map<string, number>;
  familyOf: Map<string, Family>;
}

function placeFamilies(own: Family, acquaintances: Acquaintance[]): Placement {
  const centers = new Map(own.positions);
  const bands = new Map<number, Band>([
    [0, { left: own.left, right: own.right, members: own.members }],
  ]);
  const familyOf = new Map(own.members.map(id => [id, own]));

  for (const side of [-1, 1] as const) {
    const ofSide = acquaintances.filter(a => a.side === side);
    const maxDepth = Math.max(0, ...ofSide.map(({ depth }) => depth));
    let index = 0;
    let edge = side === 1 ? own.right : own.left;
    for (let depth = 1; depth <= maxDepth; depth++) {
      // Beside whoever knows them.
      const items = ofSide
        .filter(a => a.depth === depth)
        .map(({ family, through }) => ({
          family,
          desired: centers.get(through)!.y,
          before: -family.top,
          after: family.bottom,
        }))
        .sort((a, b) => a.desired - b.desired);
      const total = items.reduce(
        (sum, { before, after }) => sum + before + after + STACK_GAP,
        0,
      );
      const count = Math.min(
        items.length,
        Math.ceil(total / MAX_COLUMN_HEIGHT),
      );
      for (let column = 0; column < count; column++) {
        const stacked = items.filter((_, i) => i % count === column);
        const width = Math.max(
          ...stacked.map(({ family }) => family.right - family.left),
        );
        const inner = edge + side * COLUMN_GAP;
        edge = inner + side * width;
        index += side;
        bands.set(index, {
          left: Math.min(inner, edge),
          right: Math.max(inner, edge),
          members: stacked.flatMap(({ family }) => family.members),
        });
        spread(stacked, STACK_GAP).forEach((y, i) => {
          const { family } = stacked[i];
          const x = inner - (side === 1 ? family.left : family.right);
          family.positions.forEach((position, id) => {
            centers.set(id, { x: position.x + x, y: position.y + y });
            familyOf.set(id, family);
          });
        });
      }
    }
  }

  const bandOf = new Map(
    [...bands].flatMap(([index, { members }]) =>
      members.map((id): [string, number] => [id, index]),
    ),
  );
  return { centers, bands, bandOf, familyOf };
}

interface Route {
  points: Point[];
  /** Whether the points are those of a cubic Bézier curve. */
  isCurve: boolean;
  /** Where the label can be, the best first. */
  labels: Point[];
}

function routeEdges(
  edges: RelationshipGraph['edges'],
  { centers, bands, bandOf, familyOf }: Placement,
): Route[] {
  const sideBetween = (from: string, to: string): Direction => {
    const [a, b] = [bandOf.get(from)!, bandOf.get(to)!];
    // In the same column, lines go around on the outside.
    return (a === b ? a > 0 : b > a) ? 1 : -1;
  };
  /** The side of `to` that a line between columns arrives at. */
  const arrivalOf = (from: string, to: string) =>
    bandOf.get(from) === bandOf.get(to)
      ? sideBetween(from, to)
      : (-sideBetween(from, to) as Direction);

  // Lines that arrive at the same side of someone are next to each other.
  const arrivals = new Map<string, string[]>();
  for (const { from, to } of edges) {
    if (familyOf.get(from) !== familyOf.get(to)) {
      const key = `${to} ${arrivalOf(from, to)}`;
      arrivals.set(key, [...(arrivals.get(key) ?? []), from]);
    }
  }

  // Each person's lines have a place of their own to go up and down.
  const channels = new Map<number, string[]>();
  const channelAt = (band: number, side: Direction, from: string) => {
    // The channels are at the end of the gap that is nearer to the user.
    const isOutside = band === 0 || Math.sign(band) === side;
    const inner = isOutside ? band : band + side;
    const ofOwn = isOutside ? side : -side;
    const away = inner === 0 ? ofOwn : Math.sign(inner);
    const key = inner + away * 0.5;
    const users = channels.get(key) ?? [];
    if (!users.includes(from)) {
      users.push(from);
    }
    channels.set(key, users);
    const { left, right } = bands.get(inner)!;
    return (
      (away === 1 ? right : left) + away * (16 + (users.indexOf(from) % 5) * 8)
    );
  };

  /** From the box of a person to beside their column. */
  const leave = (id: string, side: Direction, towards: number, port = 0) => {
    const { x, y } = centers.get(id)!;
    const isBlocked = bands
      .get(bandOf.get(id)!)!
      .members.map(other => centers.get(other)!)
      .some(
        other =>
          Math.abs(other.y - y) < NODE_HEIGHT && (other.x - x) * side > 0,
      );
    if (!isBlocked) {
      return [{ x: x + (side * NODE_WIDTH) / 2, y: y + port }];
    }
    const vertical = towards < y ? -1 : 1;
    const start = {
      x: x + (side * NODE_WIDTH) / 4,
      y: y + (vertical * NODE_HEIGHT) / 2,
    };
    return [start, { x: start.x, y: start.y + vertical * LANE }];
  };

  /** Where a line can go through a whole column. */
  const passAt = (band: number, desired: number) => {
    const ys = bands.get(band)!.members.map(id => centers.get(id)!.y);
    const reach = NODE_HEIGHT / 2 + LANE;
    const isFree = (y: number) =>
      ys.every(other => Math.abs(other - y) >= reach);
    return [desired, ...ys.flatMap(y => [y - reach, y + reach])]
      .filter(isFree)
      .sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired))[0];
  };

  return edges.map(({ from, to, label }) => {
    const a = centers.get(from)!;
    const b = centers.get(to)!;
    const family = familyOf.get(from)!;
    if (family === familyOf.get(to)) {
      const isBetween = family.members.some(id => {
        const { x, y } = centers.get(id)!;
        return y === a.y && (x - a.x) * (x - b.x) < 0;
      });
      return routeInFamily(a, b, isBetween);
    }

    const side = sideBetween(from, to);
    const arrival = arrivalOf(from, to);
    const sources = arrivals.get(`${to} ${arrival}`)!;
    const port =
      (sources.indexOf(from) - (sources.length - 1) / 2) *
      Math.min(14, (NODE_HEIGHT - 8) / sources.length);

    const start = leave(from, side, b.y);
    const end = leave(to, arrival, a.y, port).reverse();
    const points = [...start];
    /** Goes along a gap to another height. */
    const turn = (x: number, y: number) =>
      points.push({ x, y: points.at(-1)!.y }, { x, y });
    const last = bandOf.get(to)!;
    let band = bandOf.get(from)!;
    while (band !== last && band + side !== last) {
      const x = channelAt(band, side, from);
      band += side;
      turn(x, passAt(band, end[0].y));
    }
    const channel = channelAt(band, side, from);
    const turnedFrom = points.at(-1)!.y;
    turn(channel, end[0].y);
    points.push(...end);

    if (bandOf.get(from) === last) {
      // Beside the part that goes up or down.
      return {
        points,
        isCurve: false,
        labels: [
          {
            x: channel + side * (labelWidth(label) / 2 + 6),
            y: (turnedFrom + end[0].y) / 2,
          },
        ],
      };
    }
    // Beside `to`, but not where the lines go up and down.
    const isOuterEnd = Math.sign(last) === -arrival;
    const beside =
      end[0].x +
      arrival *
        ((COLUMN_GAP - CHANNELS_WIDTH) / 2 + (isOuterEnd ? 0 : CHANNELS_WIDTH));
    return {
      points,
      isCurve: false,
      labels: [0, 20, -20].map(dx => ({ x: beside + dx, y: end[0].y })),
    };
  });
}

function routeInFamily(a: Point, b: Point, isBetween: boolean): Route {
  let points: Point[];
  if (a.y !== b.y) {
    const down = Math.sign(b.y - a.y);
    const start = a.y + (down * NODE_HEIGHT) / 2;
    const end = b.y - (down * NODE_HEIGHT) / 2;
    const middle = (start + end) / 2;
    points = [
      { x: a.x, y: start },
      { x: a.x, y: middle },
      { x: b.x, y: middle },
      { x: b.x, y: end },
    ];
  } else {
    const side = Math.sign(b.x - a.x);
    if (!isBetween) {
      const start = { x: a.x + (side * NODE_WIDTH) / 2, y: a.y };
      const end = { x: b.x - (side * NODE_WIDTH) / 2, y: b.y };
      return {
        points: [start, end],
        isCurve: false,
        labels: [{ x: (start.x + end.x) / 2, y: a.y }],
      };
    }
    // Over those between them.
    const top = a.y - NODE_HEIGHT / 2;
    const startX = a.x + (side * NODE_WIDTH) / 4;
    const endX = b.x - (side * NODE_WIDTH) / 4;
    points = [
      { x: startX, y: top },
      { x: startX, y: top - 50 },
      { x: endX, y: top - 50 },
      { x: endX, y: top },
    ];
  }
  return {
    points,
    isCurve: true,
    labels: [0.5, 0.65, 0.35, 0.75, 0.25].map(t => pointAt(points, t)),
  };
}

/** Picks a place for each label that isn't on a person or another label. */
function placeLabels(
  edges: RelationshipGraph['edges'],
  routes: Route[],
  centers: Point[],
): Point[] {
  const taken = centers.map(center => ({
    ...center,
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
  }));
  return routes.map(({ labels }, index) => {
    const width = labelWidth(edges[index].label);
    const label =
      labels.find(({ x, y }) =>
        taken.every(
          other =>
            Math.abs(other.x - x) >= (other.width + width) / 2 ||
            Math.abs(other.y - y) >= (other.height + LABEL_HEIGHT - 2) / 2,
        ),
      ) ?? labels[0];
    taken.push({ ...label, width, height: LABEL_HEIGHT - 2 });
    return label;
  });
}

/** Straight lines with round corners. */
function linesOf(points: Point[]) {
  const corners = points.filter(
    ({ x, y }, i) => i === 0 || x !== points[i - 1].x || y !== points[i - 1].y,
  );
  const towards = (from: Point, to: Point) => {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const part = Math.min(CORNER, length / 2) / length;
    return `${from.x + (to.x - from.x) * part} ${
      from.y + (to.y - from.y) * part
    }`;
  };
  return corners
    .map((point, i) => {
      if (i === 0) {
        return `M ${point.x} ${point.y}`;
      }
      if (i === corners.length - 1) {
        return `L ${point.x} ${point.y}`;
      }
      return `L ${towards(point, corners[i - 1])} Q ${point.x} ${
        point.y
      } ${towards(point, corners[i + 1])}`;
    })
    .join(' ');
}
