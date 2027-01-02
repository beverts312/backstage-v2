import { Entity, parseEntityRef } from '@backstage/catalog-model';
import {
  CloudResourceType,
  isCloudResource,
} from '@beverts312/backstage-plugin-cloud-resources-common';
import { GraphNode, ResourceGraph } from '../../graph/resourceGraph';
import { DiagramGroup, DiagramModel } from '../diagram';

/** From where traffic comes in to where data is, and what protects them. */
const LAYERS = [
  'ingress',
  'apps',
  'compute',
  'messaging',
  'data',
  'other',
  'security',
] as const;

/** Placement is for what has others in it, which isn't drawn. */
type Layer = (typeof LAYERS)[number] | 'placement';

const LABELS: Record<(typeof LAYERS)[number], string> = {
  ingress: 'Ingress',
  apps: 'Systems and components',
  compute: 'Compute',
  messaging: 'Messaging',
  data: 'Data',
  other: 'Other',
  security: 'Security',
};

const LAYER_OF_TYPE: Record<CloudResourceType, Layer> = {
  account: 'placement',
  network: 'placement',
  subnet: 'placement',
  'dns-zone': 'ingress',
  'dns-record': 'ingress',
  cdn: 'ingress',
  gateway: 'ingress',
  'load-balancer': 'ingress',
  'api-gateway': 'ingress',
  'private-endpoint': 'ingress',
  cluster: 'compute',
  'container-service': 'compute',
  function: 'compute',
  vm: 'compute',
  queue: 'messaging',
  topic: 'messaging',
  stream: 'messaging',
  database: 'data',
  cache: 'data',
  bucket: 'data',
  warehouse: 'data',
  filesystem: 'data',
  registry: 'data',
  key: 'security',
  secret: 'security',
  identity: 'security',
  certificate: 'security',
  firewall: 'security',
};

const layerOfEntity = (entity: Entity): Layer => {
  if (isCloudResource(entity)) {
    return LAYER_OF_TYPE[entity.spec.type];
  }
  return entity.kind === 'Resource' ? 'other' : 'apps';
};

export const isSecurity = (entity: Entity) =>
  layerOfEntity(entity) === 'security';

/**
 * Whether to go on from what a resource leads to. Many that have nothing else
 * to do with each other share a network or a key.
 */
export const isWorthExpanding = (entity: Entity) =>
  !['placement', 'security', 'other'].includes(layerOfEntity(entity));

/** The layer of a node, also if there is only an edge to tell. */
function layerOf(node: GraphNode, graph: ResourceGraph): Layer {
  if (node.entity) {
    return layerOfEntity(node.entity);
  }
  if (parseEntityRef(node.ref).kind !== 'resource') {
    return 'apps';
  }
  // A workload that runs as an identity says so itself, so if that end is
  // missing, it is another identity.
  return graph.edges.some(
    ({ kind, source, target }) =>
      (target === node.ref && ['encrypted-by', 'runs-as'].includes(kind)) ||
      (source === node.ref && kind === 'runs-as'),
  )
    ? 'security'
    : 'other';
}

/** Whether there is a cloud resource in the graph, or a ref to a resource. */
export const hasResources = (graph: ResourceGraph) =>
  graph.nodes.some(({ ref, entity }) =>
    entity ? isCloudResource(entity) : parseEntityRef(ref).kind === 'resource',
  );

/**
 * The resources of a graph in layers, from ingress to data. The accounts,
 * networks and subnets they are in are left out, also if one is the root: the
 * topology shows those, and lines from all that is in one would hide the rest.
 */
export function buildSystemDiagram(
  graph: ResourceGraph,
  options: { showSecurity: boolean },
): { model: DiagramModel; securityCount: number } {
  const layers = new Map<Layer, GraphNode[]>();
  for (const node of graph.nodes) {
    const layer = layerOf(node, graph);
    if (layer !== 'placement') {
      layers.set(layer, [...(layers.get(layer) ?? []), node]);
    }
  }
  const securityCount = layers.get('security')?.length ?? 0;

  const shown = new Set<string>();
  const items = LAYERS.flatMap((layer, order): DiagramGroup[] => {
    const nodes = layers.get(layer);
    if (!nodes) {
      return [];
    }
    const isCollapsed = layer === 'security' && !options.showSecurity;
    if (!isCollapsed) {
      nodes.forEach(({ ref }) => shown.add(ref));
    }
    return [
      {
        type: 'group',
        id: `layer ${layer}`,
        kind: 'other',
        label: LABELS[layer],
        detail: isCollapsed
          ? `${nodes.length} ${
              nodes.length === 1 ? 'resource' : 'resources'
            }, not shown`
          : undefined,
        order,
        items: isCollapsed
          ? []
          : nodes.map(({ ref, entity }) => ({
              type: 'node',
              id: ref,
              ref,
              entity,
            })),
      },
    ];
  });
  return {
    model: {
      items,
      edges: graph.edges.filter(
        ({ source, target }) => shown.has(source) && shown.has(target),
      ),
    },
    securityCount,
  };
}
