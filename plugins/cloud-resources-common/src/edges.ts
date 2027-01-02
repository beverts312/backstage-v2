import {
  Entity,
  getCompoundEntityRef,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { getCloudResourceSpec } from './entity';

/**
 * The kinds of edge between cloud resources, used to draw diagrams. Each
 * reference field maps to exactly one kind; see {@link RESOURCE_EDGE_FIELDS}.
 *
 * - `contains`: an account holds a resource, a parent account holds a child, a DNS
 *   zone holds a record, or a server holds a file system.
 * - `attached-to`: a resource is placed in a network or subnet (a subnet in
 *   its network, and a gateway in the networks it connects, too), or a
 *   container service runs on a cluster.
 * - `routes-to`: traffic flows from a load balancer, CDN or DNS record to its
 *   targets, from an API gateway to its backends, or from a private endpoint to its
 *   service.
 * - `peers-with`: networks are peered.
 * - `triggers`: an event source invokes a function.
 * - `publishes-to`: a topic delivers to a subscriber, or a stream to a
 *   consumer.
 * - `encrypted-by`: data is encrypted with a key.
 * - `runs-as`: a workload, or another identity, acts as an identity.
 * - `can-access`: an identity has access to a resource, at the level in the
 *   edge's label.
 * - `protects`: a firewall filters traffic to a resource or network.
 * - `dead-letters-to`: a queue sends failed messages to another queue.
 * - `mounts`: a workload or machine mounts a file system.
 *
 * @public
 */
export const RESOURCE_EDGE_KINDS = [
  'contains',
  'attached-to',
  'routes-to',
  'peers-with',
  'triggers',
  'publishes-to',
  'encrypted-by',
  'runs-as',
  'can-access',
  'dead-letters-to',
  'protects',
  'mounts',
] as const;

/**
 * A kind of edge between cloud resources.
 *
 * @public
 */
export type ResourceEdgeKind = (typeof RESOURCE_EDGE_KINDS)[number];

/**
 * How a reference field becomes an edge.
 *
 * @public
 */
export interface ResourceEdgeField {
  /** The `spec` field holding the reference. */
  field: string;
  /** Whether the field holds a list of references. */
  list: boolean;
  /** Where the reference is in each item, if the items are objects. */
  key?: string;
  /** Where the label of the edge is in each item, if it has one. */
  labelKey?: string;
  kind: ResourceEdgeKind;
  /**
   * Which way the edge points. `out` goes from the resource to the referenced
   * entity; `in` goes from the referenced entity to the resource.
   */
  direction: 'out' | 'in';
}

/**
 * Every reference field of the cloud resource types and the edge it produces,
 * in the order edges are returned.
 *
 * @public
 */
export const RESOURCE_EDGE_FIELDS: readonly ResourceEdgeField[] = [
  { field: 'account', list: false, kind: 'contains', direction: 'in' },
  { field: 'network', list: false, kind: 'attached-to', direction: 'out' },
  { field: 'subnet', list: false, kind: 'attached-to', direction: 'out' },
  { field: 'subnets', list: true, kind: 'attached-to', direction: 'out' },
  { field: 'networks', list: true, kind: 'attached-to', direction: 'out' },
  { field: 'cluster', list: false, kind: 'attached-to', direction: 'out' },
  {
    field: 'encryptionKey',
    list: false,
    kind: 'encrypted-by',
    direction: 'out',
  },
  { field: 'identity', list: false, kind: 'runs-as', direction: 'out' },
  {
    field: 'deadLetterQueue',
    list: false,
    kind: 'dead-letters-to',
    direction: 'out',
  },
  { field: 'parent', list: false, kind: 'contains', direction: 'in' },
  { field: 'dnsZone', list: false, kind: 'contains', direction: 'in' },
  { field: 'triggers', list: true, kind: 'triggers', direction: 'in' },
  { field: 'origins', list: true, kind: 'routes-to', direction: 'out' },
  { field: 'targets', list: true, kind: 'routes-to', direction: 'out' },
  { field: 'peers', list: true, kind: 'peers-with', direction: 'out' },
  { field: 'subscribers', list: true, kind: 'publishes-to', direction: 'out' },
  { field: 'service', list: false, kind: 'routes-to', direction: 'out' },
  { field: 'appliesTo', list: true, kind: 'protects', direction: 'out' },
  { field: 'backends', list: true, kind: 'routes-to', direction: 'out' },
  { field: 'consumers', list: true, kind: 'publishes-to', direction: 'out' },
  { field: 'server', list: false, kind: 'contains', direction: 'in' },
  { field: 'mounts', list: true, key: 'by', kind: 'mounts', direction: 'in' },
  {
    field: 'trustedBy',
    list: true,
    key: 'identity',
    kind: 'runs-as',
    direction: 'in',
  },
  {
    field: 'access',
    list: true,
    key: 'resource',
    labelKey: 'level',
    kind: 'can-access',
    direction: 'out',
  },
];

/**
 * A typed, directed edge between two entities, from {@link getResourceEdges}.
 *
 * @public
 */
export interface ResourceEdge {
  kind: ResourceEdgeKind;
  /** Entity ref of the source, as `kind:namespace/name`. */
  source: string;
  /** Entity ref of the target, as `kind:namespace/name`. */
  target: string;
  /** The `spec` field of the resource the edge comes from. */
  field: string;
  /** More about the edge, such as the level of access. */
  label?: string;
}

/**
 * The typed edges declared by a cloud resource's reference fields. Returns an
 * empty list for entities that are not cloud resources or whose spec is
 * invalid, matching the relations the catalog emits.
 *
 * References default to `kind: Resource` and the entity's own namespace. The
 * referenced entity does not have to exist in the catalog.
 *
 * @public
 */
export function getResourceEdges(entity: Entity): ResourceEdge[] {
  if (!getCloudResourceSpec(entity)?.success) {
    return [];
  }
  const self = getCompoundEntityRef(entity);
  const selfRef = stringifyEntityRef(self);
  const spec = entity.spec as Record<string, unknown>;
  const toRef = (value: unknown) =>
    stringifyEntityRef(
      parseEntityRef(value as string, {
        defaultKind: 'resource',
        defaultNamespace: self.namespace,
      }),
    );

  const edges: ResourceEdge[] = [];
  for (const edgeField of RESOURCE_EDGE_FIELDS) {
    const { field, list, key, labelKey, kind, direction } = edgeField;
    const value = spec[field];
    if (value === undefined) {
      continue;
    }
    // Fields outside a type's schema are not validated, so skip anything that
    // is not a reference rather than throw.
    let values: unknown[] = [value];
    if (list) {
      values = Array.isArray(value) ? value : [];
    }
    for (const entry of values) {
      const fields = entry as Record<string, unknown> | null;
      const item = key ? fields?.[key] : entry;
      if (typeof item !== 'string' || !item.trim()) {
        continue;
      }
      let other: string;
      try {
        other = toRef(item);
      } catch {
        continue;
      }
      const label = labelKey ? fields?.[labelKey] : undefined;
      const [source, target] =
        direction === 'out' ? [selfRef, other] : [other, selfRef];
      edges.push({
        kind,
        source,
        target,
        field,
        ...(typeof label === 'string' && { label }),
      });
    }
  }
  return edges;
}
