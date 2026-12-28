import { parseEntityRef } from '@backstage/catalog-model';
import {
  CloudResourceType,
  getResourceEdges,
  isCloudResource,
} from '@beverts312/backstage-plugin-cloud-resources-common';
import { GraphNode, ResourceGraph } from '../../graph/resourceGraph';
import {
  DiagramGroup,
  DiagramItem,
  DiagramModel,
  groupOfEntity,
} from '../diagram';

const typeOf = (node: GraphNode | undefined): CloudResourceType | undefined =>
  node?.entity && isCloudResource(node.entity)
    ? node.entity.spec.type
    : undefined;
const specOf = (node: GraphNode) =>
  (node.entity?.spec ?? {}) as Record<string, unknown>;

/**
 * What traffic comes in or goes out through. It goes next to its network, not
 * in it, unless it says which subnet it is in.
 */
function isAtTheEdge(node: GraphNode): boolean {
  switch (typeOf(node)) {
    case 'api-gateway':
    case 'cdn':
    case 'dns-record':
    case 'dns-zone':
    case 'gateway':
      return true;
    case 'load-balancer':
      return specOf(node).scheme === 'external';
    default:
      return false;
  }
}

/** The part that all paths start with. */
function commonStart(paths: string[][]): string[] {
  const [first = [], ...others] = paths;
  const end = first.findIndex((id, index) =>
    others.some(path => path[index] !== id),
  );
  return end < 0 ? first : first.slice(0, end);
}

const zoneId = (network: string, zone: string) => `zone ${zone} of ${network}`;
const looseId = (account: string) => `not in a network of ${account}`;

/**
 * The network layout of a graph: account › network › zone › subnet ›
 * resources.
 *
 * A resource in more than one subnet goes in the smallest group that has all
 * of them, with edges to each. One in no network goes in a group for those in
 * its account.
 */
export function buildTopology(
  graph: ResourceGraph,
  rootRef: string,
): DiagramModel {
  const nodes = new Map(graph.nodes.map(node => [node.ref, node]));
  // Those above the root account say nothing about its networks.
  for (const { kind, source, target } of graph.edges) {
    if (
      kind === 'contains' &&
      target === rootRef &&
      typeOf(nodes.get(rootRef)) === 'account'
    ) {
      nodes.delete(source);
    }
  }

  const attachedTo = new Map<string, string[]>();
  for (const { kind, source, target } of graph.edges) {
    if (kind === 'attached-to') {
      attachedTo.set(source, [...(attachedTo.get(source) ?? []), target]);
    }
  }

  const groups = new Map<string, DiagramGroup>();
  const top: DiagramItem[] = [];
  /** The items of the last group of a path. */
  const itemsOf = (path: string[]): DiagramItem[] =>
    path.length ? groups.get(path[path.length - 1])!.items : top;
  const addGroup = (path: string[], group: DiagramGroup) => {
    if (!groups.has(group.id)) {
      groups.set(group.id, group);
      itemsOf(path).push(group);
    }
    return [...path, group.id];
  };

  const accountPath = (node: GraphNode, seen: string[] = []): string[] => {
    const edge =
      node.entity &&
      getResourceEdges(node.entity).find(
        ({ field }) =>
          field === (typeOf(node) === 'account' ? 'parent' : 'account'),
      );
    // A parent account is only a group if it is in the graph.
    if (
      !edge ||
      seen.includes(edge.source) ||
      (edge.field === 'parent' && !nodes.has(edge.source))
    ) {
      return [];
    }
    const ref = edge.source;
    const account = nodes.get(ref);
    const path = account ? accountPath(account, [...seen, ref]) : [];
    return addGroup(
      path,
      account?.entity
        ? groupOfEntity(ref, account.entity, 'account', [])
        : {
            type: 'group',
            id: ref,
            kind: 'account',
            label: parseEntityRef(ref).name,
            items: [],
          },
    );
  };

  const networkPath = (network: GraphNode) =>
    addGroup(
      accountPath(network),
      groupOfEntity(network.ref, network.entity!, 'network', []),
    );
  const loosePath = (node: GraphNode) => {
    const path = accountPath(node);
    return addGroup(path, {
      type: 'group',
      id: looseId(path[path.length - 1] ?? 'any account'),
      kind: 'other',
      label: 'Not in a network',
      items: [],
    });
  };
  const attached = (ref: string, type: CloudResourceType) =>
    (attachedTo.get(ref) ?? [])
      .map(target => nodes.get(target)!)
      .filter(node => typeOf(node) === type);

  const subnetPath = (subnet: GraphNode) => {
    const [network] = attached(subnet.ref, 'network');
    let path = network ? networkPath(network) : loosePath(subnet);
    const { zone } = specOf(subnet);
    if (network && typeof zone === 'string') {
      path = addGroup(path, {
        type: 'group',
        id: zoneId(network.ref, zone),
        kind: 'zone',
        label: zone,
        items: [],
      });
    }
    return addGroup(
      path,
      groupOfEntity(subnet.ref, subnet.entity!, 'subnet', []),
    );
  };

  /** Where the network fields of a resource put it, if they do. */
  const placementOf = (
    node: GraphNode,
    seen: string[] = [],
  ): string[] | undefined => {
    const subnets = attached(node.ref, 'subnet').map(subnetPath);
    const inSubnets = commonStart(subnets);
    // Also if its subnets are in networks that have only the account in common.
    if (inSubnets.length) {
      return inSubnets;
    }
    const networks = attached(node.ref, 'network');
    if (networks.length === 1 && !isAtTheEdge(node)) {
      return networkPath(networks[0]);
    }
    // A service is where its cluster is.
    const [cluster] = attached(node.ref, 'cluster');
    return cluster && !networks.length && !seen.includes(cluster.ref)
      ? placementOf(cluster, [...seen, cluster.ref])
      : undefined;
  };

  // Groups come first. Adding one adds those around it.
  const all = [...nodes.values()];
  for (const node of all) {
    if (typeOf(node) === 'account') {
      addGroup(
        accountPath(node),
        groupOfEntity(node.ref, node.entity!, 'account', []),
      );
    } else if (typeOf(node) === 'network') {
      networkPath(node);
    } else if (typeOf(node) === 'subnet') {
      subnetPath(node);
    }
  }
  for (const node of all) {
    if (groups.has(node.ref)) {
      continue;
    }
    let path = placementOf(node);
    if (!path) {
      const isConnected =
        isAtTheEdge(node) || attached(node.ref, 'network').length > 0;
      // What isn't in the catalog has no account.
      path = isConnected || !node.entity ? accountPath(node) : loosePath(node);
    }
    itemsOf(path).push({
      type: 'node',
      id: node.ref,
      ref: node.ref,
      entity: node.entity,
    });
  }

  return {
    items: top,
    edges: graph.edges.filter(
      ({ kind, source, target }) =>
        nodes.has(source) &&
        nodes.has(target) &&
        // The groups show these.
        !(kind === 'contains' && typeOf(nodes.get(source)) === 'account'),
    ),
  };
}

export interface TopologyFilters {
  vendor?: string;
  region?: string;
  environment?: string;
}

/**
 * The model with only the resources that match, and the groups around them.
 * The groups that match themselves stay too, and the root always does.
 */
export function filterTopology(
  model: DiagramModel,
  filters: TopologyFilters,
  specs: ReadonlyMap<string, Record<string, unknown>>,
  rootRef: string,
): DiagramModel {
  const active = Object.entries(filters).filter(([, value]) => value);
  if (!active.length) {
    return model;
  }
  const matches = (id: string) => {
    const spec = specs.get(id);
    return !!spec && active.every(([key, value]) => spec[key] === value);
  };
  const ids = new Set<string>();
  const keep = (items: DiagramItem[]): DiagramItem[] =>
    items.flatMap((item): DiagramItem[] => {
      const kept =
        item.type === 'group' ? { ...item, items: keep(item.items) } : item;
      const isKept =
        item.id === rootRef ||
        (kept.type === 'group' && kept.items.length > 0) ||
        // An account that matches has nothing to show without its resources.
        (matches(item.id) &&
          !(kept.type === 'group' && kept.kind === 'account'));
      if (!isKept) {
        return [];
      }
      ids.add(item.id);
      return [kept];
    });
  const items = keep(model.items);
  return {
    items,
    edges: model.edges.filter(
      ({ source, target }) => ids.has(source) && ids.has(target),
    ),
  };
}
