import { Text } from '@backstage/ui';
import { Fields } from '../Fields';
import { formatValue, getDetails } from '../detailFields';
import { DiagramNode, describeNode } from './model';
import { RISK_LABELS, getRisks } from './risks';
import { Size, View } from './view';
import { Box } from './layout';

const WIDTH = 300;
const GAP = 8;

/** More about a node than fits in it, below or above it. */
export function NodeDetails(props: {
  id: string;
  node: DiagramNode;
  box: Box;
  view: View;
  size: Size;
}) {
  const { id, node, box, view, size } = props;
  const { name, term } = describeNode(node);
  const spec = (node.entity?.spec ?? {}) as Record<string, unknown>;
  const flags = getRisks(node.entity).map(risk => RISK_LABELS[risk]);
  const environment = formatValue(spec.environment);
  const rows = [
    ...(flags.length ? [{ label: 'Flags', value: flags.join(', ') }] : []),
    ...(environment ? [{ label: 'Environment', value: environment }] : []),
    ...(node.entity ? getDetails(node.entity) : []),
  ];
  const top = view.y + view.scale * box.y;
  const bottom = top + view.scale * box.height;
  const isBelow = bottom < size.height / 2;
  return (
    <div
      id={id}
      role="tooltip"
      style={{
        position: 'absolute',
        left: Math.max(
          0,
          Math.min(size.width - WIDTH, view.x + view.scale * box.x),
        ),
        ...(isBelow
          ? { top: bottom + GAP }
          : { bottom: size.height - top + GAP }),
        width: WIDTH,
        maxWidth: '100%',
        boxSizing: 'border-box',
        padding: 12,
        borderRadius: 6,
        border: '1px solid var(--bui-border-2)',
        background: 'var(--bui-bg-app)',
        boxShadow: '0 4px 12px rgb(0 0 0 / 20%)',
        overflowWrap: 'anywhere',
        // It must not get in the way of what is below it.
        pointerEvents: 'none',
        zIndex: 1,
      }}
    >
      <Text as="p" variant="body-medium" weight="bold">
        {name}
      </Text>
      <Text as="p" variant="body-small" color="secondary">
        {term}
      </Text>
      {rows.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <Fields rows={rows} />
        </div>
      )}
    </div>
  );
}
