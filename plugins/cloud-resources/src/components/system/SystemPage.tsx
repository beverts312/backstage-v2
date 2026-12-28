import { stringifyEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Flex, Select, Switch, Text } from '@backstage/ui';
import { useMemo, useState } from 'react';
import { useResourceGraph } from '../../graph/useResourceGraph';
import { Diagram } from '../diagram';
import {
  buildSystemDiagram,
  hasResources,
  isSecurity,
  isWorthExpanding,
} from './systemModel';

const DEPTHS = [1, 2, 3, 4, 5];

/**
 * How traffic and data go through the cloud resources around an entity, from
 * ingress to data. The entity is a cloud resource, or a system or component
 * that uses some.
 */
export function SystemPage() {
  const { entity } = useEntity();
  const rootRef = stringifyEntityRef(entity);
  // A system's resources are behind its components.
  const [depth, setDepth] = useState(entity.kind === 'System' ? 3 : 2);
  const [showSecurity, setShowSecurity] = useState(() => isSecurity(entity));
  const { graph, loading, error } = useResourceGraph(entity, {
    depth,
    shouldExpand: isWorthExpanding,
  });
  const diagram = useMemo(
    () =>
      // Not the one of the entity that was shown before.
      graph?.nodes[0].ref === rootRef
        ? buildSystemDiagram(graph, { showSecurity })
        : undefined,
    [graph, rootRef, showSecurity],
  );

  if (error) {
    return (
      <Text color="danger">Failed to load the diagram: {error.message}</Text>
    );
  }
  if (!graph || !diagram) {
    return loading ? <Text color="secondary">Loading…</Text> : null;
  }
  const isEmpty = !hasResources(graph) || !diagram.model.items.length;
  return (
    <Flex direction="column" gap="4">
      <Flex gap="4" align="end" style={{ flexWrap: 'wrap' }}>
        <div style={{ width: 120 }}>
          <Select
            label="Steps away"
            options={DEPTHS.map(value => ({
              value: String(value),
              label: String(value),
            }))}
            value={String(depth)}
            onChange={value => setDepth(Number(value))}
          />
        </div>
        {diagram.securityCount > 0 && (
          <Switch
            label="Show security resources"
            isSelected={showSecurity}
            onChange={setShowSecurity}
          />
        )}
      </Flex>
      {graph.truncated && (
        <Text color="secondary">
          This is a large diagram: only the nearest {graph.nodes.length}{' '}
          resources are shown.
        </Text>
      )}
      {isEmpty ? (
        <Text color="secondary">
          No cloud resources within {depth} {depth === 1 ? 'step' : 'steps'}.
        </Text>
      ) : (
        <Diagram
          label={`Diagram of ${entity.metadata.title ?? entity.metadata.name}`}
          model={diagram.model}
          rootId={rootRef}
          height={680}
        />
      )}
    </Flex>
  );
}
