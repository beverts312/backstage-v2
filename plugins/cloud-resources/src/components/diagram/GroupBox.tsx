import { Box, GROUP_HEADER } from './layout';
import { DiagramGroup, DiagramGroupKind } from './model';
import { fitText } from './text';

const STYLES: Record<
  DiagramGroupKind,
  { stroke: string; width: number; dash?: string; fill: string }
> = {
  account: { stroke: 'var(--bui-fg-secondary)', width: 1.5, fill: 'none' },
  network: { stroke: 'var(--bui-fg-announcement)', width: 1.5, fill: 'none' },
  zone: {
    stroke: 'var(--bui-border-2)',
    width: 1,
    dash: '6 4',
    fill: 'none',
  },
  subnet: {
    stroke: 'var(--bui-border-2)',
    width: 1,
    fill: 'var(--bui-bg-neutral-2)',
  },
  other: {
    stroke: 'var(--bui-border-2)',
    width: 1,
    dash: '2 4',
    fill: 'none',
  },
};

/** The outline of a group, which goes below edges and nodes. */
export function GroupBox(props: { group: DiagramGroup; box: Box }) {
  const { group, box } = props;
  const { stroke, width, dash, fill } = STYLES[group.kind];
  return (
    <rect
      x={box.x}
      y={box.y}
      width={box.width}
      height={box.height}
      rx={8}
      fill={fill}
      stroke={stroke}
      strokeWidth={width}
      strokeDasharray={dash}
      data-testid={`group-${group.kind}`}
    />
  );
}

/** The label of a group, which goes above edges. */
export function GroupLabel(props: {
  group: DiagramGroup;
  box: Box;
  isActive: boolean;
}) {
  const { group, box, isActive } = props;
  const width = box.width - 24;
  return (
    <g transform={`translate(${box.x} ${box.y})`}>
      <rect
        x={4}
        y={4}
        width={box.width - 8}
        height={GROUP_HEADER - 8}
        rx={6}
        fill="none"
        pointerEvents="all"
        stroke={isActive ? 'var(--bui-fg-announcement)' : 'none'}
        strokeWidth={2}
      />
      <text
        x={12}
        y={21}
        fontSize={13}
        fontWeight={600}
        fill="var(--bui-fg-primary)"
      >
        {fitText(group.label, 13, width)}
      </text>
      {group.detail && (
        <text x={12} y={37} fontSize={11} fill="var(--bui-fg-secondary)">
          {fitText(group.detail, 11, width)}
        </text>
      )}
    </g>
  );
}
