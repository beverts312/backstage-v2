import {
  Entity,
  RELATION_DEPENDENCY_OF,
  RELATION_DEPENDS_ON,
  RELATION_HAS_PART,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { CatalogApi } from '@backstage/plugin-catalog-react';
import {
  RESOURCE_EDGE_KINDS,
  ResourceEdgeKind,
  getResourceEdges,
  isCloudResource,
} from '@beverts312/backstage-plugin-cloud-resources-common';

/**
 * The kinds of edge in a graph: those the reference fields of cloud resources
 * declare, and two for plain catalog relations.
 *
 * - `depends-on`: a `dependsOn` that no reference field explains, such as a
 *   component's.
 * - `has-part`: a system or component and its parts. An account and its
 *   resources are `contains`.
 */
export const GRAPH_EDGE_KINDS = [
  ...RESOURCE_EDGE_KINDS,
  'depends-on',
  'has-part',
] as const;

export type GraphEdgeKind = ResourceEdgeKind | 'depends-on' | 'has-part';

export interface GraphNode {
  /** Entity ref, as `kind:namespace/name`. */
  ref: string;
  /**
   * Not set when the catalog doesn't return the entity: it isn't there, or the
   * user may not see it.
   */
  entity?: Entity;
  /** The number of edges between this node and the root. */
  depth: number;
}

export interface GraphEdge {
  kind: GraphEdgeKind;
  /** Entity ref of the source, which is always a node of the graph. */
  source: string;
  /** Entity ref of the target, which is always a node of the graph. */
  target: string;
  /** More about the edge, such as the level of access. */
  label?: string;
}

export interface ResourceGraph {
  /** The root first, then nearest first. */
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Whether nodes were left out to keep to `maxNodes`. */
  truncated: boolean;
}

export interface ResourceGraphOptions {
  /** How many edges to follow from the root. */
  depth?: number;
  /** The kinds of edge to follow and return. All of them by default. */
  edgeKinds?: readonly GraphEdgeKind[];
  /** The most nodes to return, with the root. */
  maxNodes?: number;
  /**
   * Whether to follow the edges of an entity, all of them by default. One that
   * isn't expanded is in the graph, but not what is only found through it. The
   * root is always expanded.
   */
  shouldExpand?: (entity: Entity) => boolean;
}

export const DEFAULT_GRAPH_DEPTH = 2;
export const DEFAULT_MAX_NODES = 200;

/** Entities by ref, or `undefined` for refs the catalog didn't return. */
type Entities = Map<string, Entity | undefined>;

const normalizeRef = (ref: string) => ref.toLocaleLowerCase('en-US');

/** The other kinds of entity that plain relations are followed to. */
const isSystemOrComponent = (kind: string) =>
  ['system', 'component'].includes(normalizeRef(kind));

function isInDiagrams(ref: string, entity: Entity | undefined) {
  if (entity) {
    return isCloudResource(entity) || isSystemOrComponent(entity.kind);
  }
  const { kind } = parseEntityRef(ref);
  return kind === 'resource' || isSystemOrComponent(kind);
}

const relationTargets = (entity: Entity, type: string) =>
  (entity.relations ?? [])
    .filter(relation => relation.type === type)
    .map(relation => normalizeRef(relation.targetRef));

/** The same for both directions, as only one end may declare an edge. */
const pairKey = (a: string, b: string) => [a, b].sort().join('|');

/** The edges between these entities, of the given kinds. */
function edgesBetween(
  entities: Entities,
  kinds: ReadonlySet<GraphEdgeKind>,
): GraphEdge[] {
  const edges = new Map<string, GraphEdge>();
  const add = (
    kind: GraphEdgeKind,
    source: string,
    target: string,
    label?: string,
  ) => {
    if (
      !kinds.has(kind) ||
      source === target ||
      !entities.has(source) ||
      !entities.has(target)
    ) {
      return;
    }
    // Peering has no direction, and both networks may declare it.
    const key =
      kind === 'peers-with' ? pairKey(source, target) : `${source}|${target}`;
    if (!edges.has(`${kind}|${key}`)) {
      edges.set(`${kind}|${key}`, {
        kind,
        source,
        target,
        ...(label && { label }),
      });
    }
  };

  // Every pair a reference field explains, also when its kind is left out, so
  // that it doesn't come back as a plain dependency.
  const explained = new Set<string>();
  for (const entity of entities.values()) {
    for (const edge of entity ? getResourceEdges(entity) : []) {
      explained.add(pairKey(edge.source, edge.target));
      add(edge.kind, edge.source, edge.target, edge.label);
    }
  }

  const addPlain = (kind: GraphEdgeKind, source: string, target: string) => {
    if (
      !explained.has(pairKey(source, target)) &&
      isInDiagrams(source, entities.get(source)) &&
      isInDiagrams(target, entities.get(target))
    ) {
      add(kind, source, target);
    }
  };
  for (const [ref, entity] of entities) {
    if (!entity) {
      continue;
    }
    for (const target of relationTargets(entity, RELATION_DEPENDS_ON)) {
      addPlain('depends-on', ref, target);
    }
    for (const source of relationTargets(entity, RELATION_DEPENDENCY_OF)) {
      addPlain('depends-on', source, ref);
    }
    if (isSystemOrComponent(entity.kind)) {
      for (const part of relationTargets(entity, RELATION_HAS_PART)) {
        addPlain('has-part', ref, part);
      }
    }
  }
  return [...edges.values()];
}

/**
 * Refs that may share an edge of the given kinds with an entity. What an
 * entity refers to is in its own spec, but what refers to it is only known
 * from its relations, which don't say the kind of edge. So these have to be
 * fetched before {@link edgesBetween} can tell.
 */
function possibleNeighbors(
  entity: Entity,
  kinds: ReadonlySet<GraphEdgeKind>,
): string[] {
  const self = stringifyEntityRef(entity);
  const declared = getResourceEdges(entity)
    .filter(edge => kinds.has(edge.kind))
    .map(edge => (edge.source === self ? edge.target : edge.source));

  const partKind = isSystemOrComponent(entity.kind) ? 'has-part' : 'contains';
  const related = [
    ...([...kinds].some(kind => kind !== 'has-part')
      ? [
          ...relationTargets(entity, RELATION_DEPENDS_ON),
          ...relationTargets(entity, RELATION_DEPENDENCY_OF),
        ]
      : []),
    ...(kinds.has(partKind) ? relationTargets(entity, RELATION_HAS_PART) : []),
  ].filter(ref => isInDiagrams(ref, undefined));

  return [...declared, ...related];
}

/**
 * The graph of cloud resources around an entity: a breadth-first walk along
 * the edges of the given kinds, in both directions. The root can also be a
 * system or component, to find the resources it uses.
 *
 * Makes at most one catalog request for each level of `depth`.
 */
export async function loadResourceGraph(
  catalog: Pick<CatalogApi, 'getEntitiesByRefs'>,
  root: Entity,
  options: ResourceGraphOptions = {},
): Promise<ResourceGraph> {
  const {
    depth: maxDepth = DEFAULT_GRAPH_DEPTH,
    edgeKinds = GRAPH_EDGE_KINDS,
    maxNodes = DEFAULT_MAX_NODES,
    shouldExpand = () => true,
  } = options;
  const kinds = new Set(edgeKinds);
  const rootRef = stringifyEntityRef(root);
  const nodes = new Map<string, GraphNode>([
    [rootRef, { ref: rootRef, entity: root, depth: 0 }],
  ]);
  // Also has the entities that turned out not to be connected.
  const fetched: Entities = new Map([[rootRef, root]]);
  const pick = (refs: Iterable<string>): Entities =>
    new Map([...refs].map(ref => [ref, fetched.get(ref)]));

  let frontier = [rootRef];
  let truncated = false;
  for (let depth = 1; depth <= maxDepth && !truncated; depth++) {
    // Only these connect to new nodes, also if another in reach has an edge.
    const expanded = frontier.flatMap(ref => {
      const entity = fetched.get(ref);
      return entity && (ref === rootRef || shouldExpand(entity))
        ? [entity]
        : [];
    });
    const candidates = new Set(
      expanded
        .flatMap(entity => possibleNeighbors(entity, kinds))
        .filter(ref => !nodes.has(ref)),
    );
    if (!candidates.size) {
      break;
    }
    const missing = [...candidates].filter(ref => !fetched.has(ref));
    if (missing.length) {
      const { items } = await catalog.getEntitiesByRefs({
        entityRefs: missing,
      });
      missing.forEach((ref, index) => fetched.set(ref, items[index]));
    }

    const from = new Set(expanded.map(entity => stringifyEntityRef(entity)));
    const connected = new Set<string>();
    for (const { source, target } of edgesBetween(
      pick([...from, ...candidates]),
      kinds,
    )) {
      if (from.has(source)) {
        connected.add(target);
      }
      if (from.has(target)) {
        connected.add(source);
      }
    }
    const found = [...candidates].filter(ref => connected.has(ref));
    const room = Math.max(0, maxNodes - nodes.size);
    truncated = found.length > room;
    frontier = found.slice(0, room);
    for (const ref of frontier) {
      nodes.set(ref, { ref, entity: fetched.get(ref), depth });
    }
  }

  return {
    nodes: [...nodes.values()],
    edges: edgesBetween(pick(nodes.keys()), kinds),
    truncated,
  };
}
