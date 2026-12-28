import {
  getVendor,
  isCloudResource,
} from '@beverts312/backstage-plugin-cloud-resources-common';
import { RiBox3Line } from '@remixicon/react';
import { VendorIcon } from '../VendorIcon';
import { formatValue } from '../detailFields';
import { RiskIcon } from './RiskIcon';
import { Box } from './layout';
import { DiagramNode, describeNode } from './model';
import { Risk } from './risks';
import { fitText } from './text';

const PADDING = 12;
const ICON = 20;
const RISK = 16;
const TEXT_START = PADDING + ICON + 10;

/** What a node looks like. What it links to is up to the diagram. */
export function ResourceNode(props: {
  node: DiagramNode;
  box: Box;
  risks: Risk[];
  /** The entity whose page the diagram is on. */
  isRoot: boolean;
  isActive: boolean;
}) {
  const { node, box, risks, isRoot, isActive } = props;
  const { name, term, location } = describeNode(node);
  const vendor =
    node.entity && isCloudResource(node.entity)
      ? formatValue((node.entity.spec as Record<string, unknown>).vendor)
      : undefined;
  const textEnd = box.width - PADDING;
  const nameEnd = textEnd - risks.length * (RISK + 4);
  return (
    <g transform={`translate(${box.x} ${box.y})`}>
      <rect
        width={box.width}
        height={box.height}
        rx={6}
        fill={node.entity ? 'var(--bui-bg-neutral-3)' : 'none'}
        // So that all of it can be pointed at, also without a fill.
        pointerEvents="all"
        stroke={
          isActive || isRoot
            ? 'var(--bui-fg-announcement)'
            : 'var(--bui-border-2)'
        }
        strokeWidth={isActive || isRoot ? 2 : 1}
        strokeDasharray={node.entity ? undefined : '6 4'}
      />
      <g
        transform={`translate(${PADDING} ${(box.height - ICON) / 2})`}
        color="var(--bui-fg-secondary)"
      >
        {node.entity && isCloudResource(node.entity) ? (
          <VendorIcon icon={getVendor(vendor ?? '').icon} size={ICON} />
        ) : (
          <RiBox3Line size={ICON} />
        )}
      </g>
      <text
        x={TEXT_START}
        y={24}
        fontSize={13}
        fontWeight={600}
        fill="var(--bui-fg-primary)"
      >
        {fitText(name, 13, nameEnd - TEXT_START)}
      </text>
      <text x={TEXT_START} y={41} fontSize={12} fill="var(--bui-fg-secondary)">
        {fitText(term, 12, textEnd - TEXT_START)}
      </text>
      <text x={TEXT_START} y={57} fontSize={11} fill="var(--bui-fg-secondary)">
        {fitText(
          node.entity ? location ?? '' : 'Not in catalog',
          11,
          textEnd - TEXT_START,
        )}
      </text>
      {risks.map((risk, index) => (
        <g
          key={risk}
          transform={`translate(${
            textEnd - RISK - index * (RISK + 4)
          } ${PADDING})`}
        >
          <RiskIcon risk={risk} size={RISK} />
        </g>
      ))}
    </g>
  );
}
