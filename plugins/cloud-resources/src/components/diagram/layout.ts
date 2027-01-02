import type { ElkNode } from 'elkjs/lib/elk-api';
import { DiagramItem, DiagramModel } from './model';

export interface Point {
  x: number;
  y: number;
}

export interface Box extends Point {
  width: number;
  height: number;
}

export const NODE_WIDTH = 220;
export const NODE_HEIGHT = 68;
/** The space above what is in a group, for its label. */
export const GROUP_HEADER = 48;
const GROUP_PADDING = 16;
const GROUP_MIN_WIDTH = 260;
const GAP = 20;
/** Fewer nodes than this without edges are left to ELK. */
const MIN_GRID = 3;

/** What the layout depends on, so that nothing else causes a new one. */
export interface LayoutInput {
  items: LayoutItem[];
  /**
   * Pairs of ids, and a label if it has one. Which kind of edge it is doesn't
   * matter.
   */
  edges: [source: string, target: string, label?: string][];
}

export interface LayoutItem {
  id: string;
  /** Set for groups, also when they are empty. */
  items?: LayoutItem[];
  /** Items with a lower one go to the left. Only at the top level. */
  order?: number;
}

export interface DiagramLayout {
  width: number;
  height: number;
  /** By the id of the node or group. */
  boxes: Map<string, Box>;
  /** In the order of the input. Not set for edges that aren't drawn. */
  routes: (Point[] | undefined)[];
  /** Where the labels go, in the same order. */
  labels: (Box | undefined)[];
}

/** Room for a label on a line. There is no DOM to measure its text with. */
const labelSize = (label: string) => ({
  width: label.length * 7 + 8,
  height: 16,
});

export const layoutInputOf = (model: DiagramModel): LayoutInput => {
  const toInput = (item: DiagramItem): LayoutItem => ({
    id: item.id,
    ...(item.type === 'group' && {
      items: item.items.map(toInput),
      order: item.order,
    }),
  });
  return {
    items: model.items.map(toInput),
    edges: model.edges.map(({ source, target, label }) =>
      label ? [source, target, label] : [source, target],
    ),
  };
};

/**
 * Lays out a diagram with ELK, which is loaded when this is first called.
 *
 * Nodes without edges go in a grid within their group, as ELK would put them
 * all in one column. An edge between a group and something in it isn't drawn,
 * as being in it says the same.
 */
export async function layoutDiagram(
  input: LayoutInput,
): Promise<DiagramLayout> {
  const parents = new Map<string, string | undefined>();
  const visit = (items: LayoutItem[], parent?: string) => {
    for (const item of items) {
      parents.set(item.id, parent);
      visit(item.items ?? [], item.id);
    }
  };
  visit(input.items);
  const isWithin = (id: string, group: string) => {
    for (let at = parents.get(id); at; at = parents.get(at)) {
      if (at === group) {
        return true;
      }
    }
    return false;
  };
  const isDrawn = ([source, target]: LayoutInput['edges'][number]) =>
    parents.has(source) &&
    parents.has(target) &&
    source !== target &&
    !isWithin(source, target) &&
    !isWithin(target, source);
  const connected = new Set(
    input.edges.filter(isDrawn).flatMap(([source, target]) => [source, target]),
  );

  const grids = new Map<string, { ids: string[]; columns: number }>();
  const toElk = (items: LayoutItem[], parent: string): ElkNode[] => {
    const loose = items.filter(item => !item.items && !connected.has(item.id));
    const inGrid = loose.length >= MIN_GRID ? loose : [];
    const children = items
      .filter(item => !inGrid.includes(item))
      .map((item): ElkNode => {
        if (!item.items) {
          return { id: item.id, width: NODE_WIDTH, height: NODE_HEIGHT };
        }
        if (!item.items.length) {
          return {
            id: item.id,
            width: GROUP_MIN_WIDTH,
            height: GROUP_HEADER + GROUP_PADDING,
          };
        }
        return {
          id: item.id,
          children: toElk(item.items, item.id),
          layoutOptions: {
            'elk.padding': `[top=${GROUP_HEADER},left=${GROUP_PADDING},bottom=${GROUP_PADDING},right=${GROUP_PADDING}]`,
            'elk.nodeSize.constraints': 'MINIMUM_SIZE',
            'elk.nodeSize.minimum': `(${GROUP_MIN_WIDTH}, ${GROUP_HEADER})`,
          },
        };
      });
    if (inGrid.length) {
      // Somewhat wider than it is high.
      const columns = Math.ceil(
        Math.sqrt((1.5 * inGrid.length * NODE_HEIGHT) / NODE_WIDTH),
      );
      const rows = Math.ceil(inGrid.length / columns);
      const id = `grid of ${parent}`;
      grids.set(id, { ids: inGrid.map(item => item.id), columns });
      children.push({
        id,
        width: columns * (NODE_WIDTH + GAP) - GAP,
        height: rows * (NODE_HEIGHT + GAP) - GAP,
      });
    }
    return children;
  };

  const topLevel = toElk(input.items, 'diagram');
  const orders = new Map(input.items.map(({ id, order }) => [id, order]));
  for (const child of topLevel) {
    const order = orders.get(child.id);
    if (order !== undefined) {
      child.layoutOptions = {
        ...child.layoutOptions,
        'elk.partitioning.partition': String(order),
      };
    }
  }
  const graph: ElkNode = {
    id: 'diagram',
    layoutOptions: {
      'elk.partitioning.activate': String(
        input.items.some(({ order }) => order !== undefined),
      ),
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.json.shapeCoords': 'ROOT',
      'elk.json.edgeCoords': 'ROOT',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.spacing.nodeNodeBetweenLayers': '56',
      'elk.spacing.nodeNode': String(GAP),
    },
    children: topLevel,
    edges: input.edges.flatMap((edge, index) =>
      isDrawn(edge)
        ? [
            {
              id: `edge ${index}`,
              sources: [edge[0]],
              targets: [edge[1]],
              ...(edge[2] && {
                labels: [
                  {
                    text: edge[2],
                    ...labelSize(edge[2]),
                    layoutOptions: { 'elk.edgeLabels.inline': 'true' },
                  },
                ],
              }),
            },
          ]
        : [],
    ),
  };
  const { default: Elk } = await import('elkjs/lib/elk.bundled.js');
  const result: ElkNode = await new Elk().layout(graph);

  const boxes = new Map<string, Box>();
  const collect = (nodes: ElkNode[] = []) => {
    for (const { id, x = 0, y = 0, width = 0, height = 0, children } of nodes) {
      const grid = grids.get(id);
      if (grid) {
        grid.ids.forEach((member, index) =>
          boxes.set(member, {
            x: x + (index % grid.columns) * (NODE_WIDTH + GAP),
            y: y + Math.floor(index / grid.columns) * (NODE_HEIGHT + GAP),
            width: NODE_WIDTH,
            height: NODE_HEIGHT,
          }),
        );
      } else {
        boxes.set(id, { x, y, width, height });
      }
      collect(children);
    }
  };
  collect(result.children);

  const routes = new Map(
    (result.edges ?? []).map(({ id, sections = [] }) => [
      id,
      sections.flatMap(({ startPoint, bendPoints = [], endPoint }) => [
        startPoint,
        ...bendPoints,
        endPoint,
      ]),
    ]),
  );
  const labels = new Map(
    (result.edges ?? []).flatMap(({ id, labels: [label] = [] }) =>
      label
        ? [
            [
              id,
              {
                x: label.x ?? 0,
                y: label.y ?? 0,
                width: label.width ?? 0,
                height: label.height ?? 0,
              },
            ] as const,
          ]
        : [],
    ),
  );
  return {
    width: result.width ?? 0,
    height: result.height ?? 0,
    boxes,
    routes: input.edges.map((_, index) => routes.get(`edge ${index}`)),
    labels: input.edges.map((_, index) => labels.get(`edge ${index}`)),
  };
}
