import { Link, Text } from '@backstage/ui';
import { ReactNode } from 'react';
import { EDGE_STYLES } from './edgeStyles';
import {
  DiagramItem,
  DiagramModel,
  describeNode,
  edgesAcross,
  flattenItems,
} from './model';
import { RISK_LABELS, getRisks } from './risks';

const nameOf = (item: DiagramItem) =>
  item.type === 'group' ? item.label : describeNode(item).name;

/**
 * The same as the diagram, as text: what is in what, and what each resource is
 * connected to.
 */
export function DiagramList(props: {
  label: string;
  model: DiagramModel;
  hrefOf: (ref: string) => string | undefined;
}) {
  const { label, model, hrefOf } = props;
  const names = new Map(
    flattenItems(model.items).map(item => [item.id, nameOf(item)]),
  );

  const edges = edgesAcross(model);

  const connectionsOf = (id: string) => {
    const connections = new Map<string, string[]>();
    const add = (phrase: string, other: string, detail?: string) => {
      const name = names.get(other);
      if (name) {
        connections.set(phrase, [
          ...(connections.get(phrase) ?? []),
          detail ? `${name} (${detail})` : name,
        ]);
      }
    };
    edges.forEach(edge => {
      if (edge.source === id) {
        add(EDGE_STYLES[edge.kind].outgoing, edge.target, edge.label);
      } else if (edge.target === id) {
        add(EDGE_STYLES[edge.kind].incoming, edge.source, edge.label);
      }
    });
    return [...connections].map(
      ([phrase, others]) => `${phrase} ${others.join(', ')}`,
    );
  };

  const renderItem = (item: DiagramItem): ReactNode => {
    const href =
      item.type === 'node' && !item.entity
        ? undefined
        : item.ref && hrefOf(item.ref);
    const { term, location } =
      item.type === 'node'
        ? describeNode(item)
        : { term: item.detail, location: undefined };
    const details = [
      term,
      location,
      ...(item.type === 'node'
        ? getRisks(item.entity).map(risk => RISK_LABELS[risk])
        : []),
    ].filter(Boolean);
    return (
      <li key={item.id}>
        {href ? <Link href={href}>{nameOf(item)}</Link> : nameOf(item)}
        {details.length > 0 && (
          <Text variant="body-small" color="secondary">
            {' '}
            {details.join(' · ')}
          </Text>
        )}
        {connectionsOf(item.id).map(connection => (
          <div key={connection}>
            <Text variant="body-small">{connection}</Text>
          </div>
        ))}
        {item.type === 'group' && item.items.length > 0 && (
          <ul>{item.items.map(renderItem)}</ul>
        )}
      </li>
    );
  };
  return <ul aria-label={label}>{model.items.map(renderItem)}</ul>;
}
