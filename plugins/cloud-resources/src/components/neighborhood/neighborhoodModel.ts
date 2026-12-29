import { isCloudResource } from '@beverts312/backstage-plugin-cloud-resources-common';
import { ResourceGraph } from '../../graph/resourceGraph';
import { DiagramModel } from '../diagram';

/** More than these don't fit in a card. */
export const MAX_NEIGHBORS = 10;

export interface Neighborhood {
  model: DiagramModel;
  /** How many neighbors there are, also those that aren't in the model. */
  total: number;
  /** The most neighbors on one side of the root. */
  rows: number;
}

/**
 * The root and what it has an edge with, without the edges between those. The
 * account is left out, as every resource is in one.
 */
export function buildNeighborhood(
  graph: ResourceGraph,
  rootRef: string,
): Neighborhood {
  const isAccount = new Map(
    graph.nodes.map(({ ref, entity }) => [
      ref,
      !!entity && isCloudResource(entity) && entity.spec.type === 'account',
    ]),
  );
  const rootEdges = graph.edges.filter(
    ({ source, target }) =>
      (source === rootRef && !isAccount.get(target)) ||
      (target === rootRef && !isAccount.get(source)),
  );
  const connected = new Set(
    rootEdges.map(({ source, target }) =>
      source === rootRef ? target : source,
    ),
  );
  const neighbors = graph.nodes.filter(({ ref }) => connected.has(ref));
  const shown = new Set(
    neighbors.slice(0, MAX_NEIGHBORS).map(({ ref }) => ref),
  );
  const edges = rootEdges.filter(
    ({ source, target }) => shown.has(source) || shown.has(target),
  );
  const incoming = new Set(
    edges.filter(e => e.target === rootRef).map(e => e.source),
  );
  const outgoing = new Set(
    edges.filter(e => e.source === rootRef).map(e => e.target),
  );
  return {
    model: {
      items: graph.nodes
        .filter(({ ref }) => ref === rootRef || shown.has(ref))
        .map(({ ref, entity }) => ({ type: 'node', id: ref, ref, entity })),
      edges,
    },
    total: neighbors.length,
    rows: Math.max(incoming.size, outgoing.size),
  };
}
