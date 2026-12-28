import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Flex, Text } from '@backstage/ui';
import {
  getResourceEdges,
  getVendor,
  isCloudResource,
} from '@beverts312/backstage-plugin-cloud-resources-common';
import { useMemo, useState } from 'react';
import { GraphEdgeKind } from '../../graph/resourceGraph';
import { useResourceGraph } from '../../graph/useResourceGraph';
import { ALL, FilterSelect, distinct } from '../FilterSelect';
import { Diagram } from '../diagram';
import { formatValue } from '../detailFields';
import { buildTopology, filterTopology } from './topologyModel';

/** Where things are, and the traffic between them. */
const EDGE_KINDS: GraphEdgeKind[] = [
  'contains',
  'attached-to',
  'routes-to',
  'peers-with',
  'protects',
];

/**
 * What a network or account has is in reach of it directly, or for a network
 * through its subnets. The rest is for what sends traffic there.
 */
const DEPTH = { account: 2, network: 3 };

/** Other accounts and networks are shown, but not what is in them. */
const expandWithin = (rootRef: string) => (entity: Entity) => {
  if (!isCloudResource(entity)) {
    return false;
  }
  switch (entity.spec.type) {
    case 'account':
      return false;
    case 'network':
      return getResourceEdges(entity).some(
        ({ field, source }) => field === 'account' && source === rootRef,
      );
    default:
      return true;
  }
};

/**
 * The network layout around a network or account: its networks, zones, subnets
 * and what runs in them, with peered networks and what traffic comes through.
 */
export function TopologyPage() {
  const { entity } = useEntity();
  const rootRef = stringifyEntityRef(entity);
  const isAccount = entity.spec?.type === 'account';
  const { graph, loading, error } = useResourceGraph(entity, {
    depth: isAccount ? DEPTH.account : DEPTH.network,
    edgeKinds: EDGE_KINDS,
    shouldExpand: expandWithin(rootRef),
  });
  const [vendor, setVendor] = useState(ALL);
  const [region, setRegion] = useState(ALL);
  const [environment, setEnvironment] = useState(ALL);

  const topology = useMemo(
    () =>
      // Not the one of the entity that was shown before.
      graph?.nodes[0].ref === rootRef
        ? buildTopology(graph, rootRef)
        : undefined,
    [graph, rootRef],
  );
  const specs = useMemo(
    () =>
      new Map(
        (graph?.nodes ?? []).map(node => [
          node.ref,
          (node.entity?.spec ?? {}) as Record<string, unknown>,
        ]),
      ),
    [graph],
  );
  const model = useMemo(
    () =>
      topology &&
      filterTopology(
        topology,
        Object.fromEntries(
          Object.entries({ vendor, region, environment }).filter(
            ([, value]) => value !== ALL,
          ),
        ),
        specs,
        rootRef,
      ),
    [topology, vendor, region, environment, specs, rootRef],
  );

  if (error) {
    return (
      <Text color="danger">Failed to load the topology: {error.message}</Text>
    );
  }
  if (!graph || !model) {
    return loading ? <Text color="secondary">Loading…</Text> : null;
  }
  const valuesOf = (key: string) =>
    distinct([...specs.values()].map(spec => formatValue(spec[key])));
  return (
    <Flex direction="column" gap="4">
      <Flex gap="3" style={{ flexWrap: 'wrap' }}>
        <FilterSelect
          label="Vendor"
          values={valuesOf('vendor')}
          value={vendor}
          onChange={setVendor}
          display={v => getVendor(v).displayName}
        />
        <FilterSelect
          label="Region"
          values={valuesOf('region')}
          value={region}
          onChange={setRegion}
        />
        <FilterSelect
          label="Environment"
          values={valuesOf('environment')}
          value={environment}
          onChange={setEnvironment}
        />
      </Flex>
      {graph.truncated && (
        <Text color="secondary">
          This is a large topology: only the first {graph.nodes.length}{' '}
          resources are shown.
        </Text>
      )}
      <Diagram
        label={`Topology of ${entity.metadata.title ?? entity.metadata.name}`}
        model={model}
        rootId={rootRef}
        height={680}
      />
    </Flex>
  );
}
