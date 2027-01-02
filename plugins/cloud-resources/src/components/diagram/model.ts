import { Entity, parseEntityRef } from '@backstage/catalog-model';
import {
  getResourceTerm,
  isCloudResource,
} from '@beverts312/backstage-plugin-cloud-resources-common';
import { GraphEdgeKind, ResourceGraph } from '../../graph/resourceGraph';
import { formatValue } from '../detailFields';

/** A resource, or a ref that isn't in the catalog when it has no entity. */
export interface DiagramNode {
  type: 'node';
  /** Unique in the diagram. The ref, unless a resource is shown twice. */
  id: string;
  ref: string;
  entity?: Entity;
}

/** What a group stands for, which sets how it is drawn. */
export type DiagramGroupKind =
  | 'account'
  | 'network'
  | 'zone'
  | 'subnet'
  | 'other';

/** A container, such as a network with its subnets. */
export interface DiagramGroup {
  type: 'group';
  /** Unique in the diagram. The ref, if it is a resource itself. */
  id: string;
  kind: DiagramGroupKind;
  label: string;
  /** Shown next to the label, such as the CIDR blocks of a network. */
  detail?: string;
  /** Set if the group is a resource itself, which the label then links to. */
  ref?: string;
  /** Groups with a lower one go to the left of others at the same level. */
  order?: number;
  items: DiagramItem[];
}

export type DiagramItem = DiagramNode | DiagramGroup;

export interface DiagramEdge {
  kind: GraphEdgeKind;
  /** The id of a node or group. */
  source: string;
  /** The id of a node or group. */
  target: string;
  /** Drawn on the line, such as the level of access. */
  label?: string;
}

export interface DiagramModel {
  items: DiagramItem[];
  edges: DiagramEdge[];
}

/** Every node and group, with groups before what is in them. */
export const flattenItems = (items: DiagramItem[]): DiagramItem[] =>
  items.flatMap(item =>
    item.type === 'group' ? [item, ...flattenItems(item.items)] : [item],
  );

/** The edges that aren't between a group and something in it. */
export function edgesAcross(model: DiagramModel): DiagramEdge[] {
  const within = new Map<string, Set<string>>();
  for (const item of flattenItems(model.items)) {
    if (item.type === 'group') {
      within.set(
        item.id,
        new Set(flattenItems(item.items).map(({ id }) => id)),
      );
    }
  }
  return model.edges.filter(
    ({ source, target }) =>
      !within.get(source)?.has(target) && !within.get(target)?.has(source),
  );
}

/** The model without the nodes that aren't in the catalog. */
export function withoutMissing(model: DiagramModel): DiagramModel {
  const keep = (items: DiagramItem[]): DiagramItem[] =>
    items.flatMap((item): DiagramItem[] => {
      if (item.type === 'group') {
        return [{ ...item, items: keep(item.items) }];
      }
      return item.entity ? [item] : [];
    });
  const items = keep(model.items);
  const ids = new Set(flattenItems(items).map(({ id }) => id));
  return {
    items,
    edges: model.edges.filter(
      ({ source, target }) => ids.has(source) && ids.has(target),
    ),
  };
}

/** The graph as a diagram without groups. */
export const modelOfGraph = (graph: ResourceGraph): DiagramModel => ({
  items: graph.nodes.map(({ ref, entity }) => ({
    type: 'node',
    id: ref,
    ref,
    entity,
  })),
  edges: graph.edges,
});

/** A group for an account, network or subnet. */
export function groupOfEntity(
  ref: string,
  entity: Entity,
  kind: DiagramGroupKind,
  items: DiagramItem[],
): DiagramGroup {
  const spec = (entity.spec ?? {}) as Record<string, unknown>;
  const { name, term } = describeNode({ ref, entity });
  return {
    type: 'group',
    id: ref,
    ref,
    kind,
    label: name,
    detail:
      [
        term,
        ...['cidrBlocks', 'cidrBlock', 'visibility'].map(key =>
          formatValue(spec[key]),
        ),
      ]
        .filter(Boolean)
        .join(' · ') || undefined,
    items,
  };
}

/** What to call a node, what it is, and where it is. */
export function describeNode(node: Pick<DiagramNode, 'ref' | 'entity'>): {
  name: string;
  term: string;
  location?: string;
} {
  const { ref, entity } = node;
  if (!entity) {
    const { kind, name } = parseEntityRef(ref);
    return { name, term: kind };
  }
  const name = entity.metadata.title ?? entity.metadata.name;
  if (!isCloudResource(entity)) {
    return { name, term: entity.kind };
  }
  const spec = entity.spec as Record<string, unknown>;
  return {
    name,
    term: getResourceTerm(
      formatValue(spec.vendor),
      entity.spec.type,
      formatValue(spec.externalId),
    ),
    location: formatValue(spec.zone) ?? formatValue(spec.region),
  };
}
