import { Text } from '@backstage/ui';
import { GraphEdgeKind } from '../../graph/resourceGraph';
import { RiskIcon } from './RiskIcon';
import { EDGE_STYLES } from './edgeStyles';
import { RISK_LABELS, Risk } from './risks';

/** What the lines and icons that are in the diagram mean. */
export function DiagramLegend(props: {
  kinds: GraphEdgeKind[];
  risks: Risk[];
}) {
  const { kinds, risks } = props;
  if (!kinds.length && !risks.length) {
    return null;
  }
  const item = { display: 'inline-flex', gap: 6, alignItems: 'center' };
  return (
    <ul
      aria-label="Legend"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '4px 16px',
        listStyle: 'none',
        margin: 0,
        padding: 0,
      }}
    >
      {kinds.map(kind => {
        const { label, color, dash, hasArrow } = EDGE_STYLES[kind];
        return (
          <li key={kind} style={item}>
            <svg width={36} height={10} aria-hidden>
              <line
                x1={0}
                x2={hasArrow ? 28 : 36}
                y1={5}
                y2={5}
                stroke={color}
                strokeWidth={1.5}
                strokeDasharray={dash}
              />
              {hasArrow && <path d="M 28 1 L 36 5 L 28 9 Z" fill={color} />}
            </svg>
            <Text variant="body-small">{label}</Text>
          </li>
        );
      })}
      {risks.map(risk => (
        <li key={risk} style={item}>
          <RiskIcon risk={risk} />
          <Text variant="body-small">{RISK_LABELS[risk]}</Text>
        </li>
      ))}
    </ul>
  );
}
