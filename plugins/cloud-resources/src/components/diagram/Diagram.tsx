import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import { Flex, Text } from '@backstage/ui';
import { ReactNode, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { GraphEdgeKind } from '../../graph/resourceGraph';
import { DiagramLegend } from './DiagramLegend';
import { DiagramList } from './DiagramList';
import { DiagramToolbar } from './DiagramToolbar';
import { GroupBox, GroupLabel } from './GroupBox';
import { NodeDetails } from './NodeDetails';
import { ResourceNode } from './ResourceNode';
import { EDGE_KINDS_IN_ORDER, EDGE_STYLES } from './edgeStyles';
import { ImageFormat, VIEWPORT_ATTRIBUTE, downloadImage } from './exportImage';
import {
  Box,
  DiagramLayout,
  LayoutInput,
  Point,
  layoutDiagram,
  layoutInputOf,
} from './layout';
import {
  DiagramGroup,
  DiagramItem,
  DiagramModel,
  DiagramNode,
  describeNode,
  flattenItems,
  withoutMissing,
} from './model';
import { RISK_LABELS, Risk, getRisks } from './risks';
import { useElementWidth } from './useElementWidth';
import { usePanZoom } from './usePanZoom';

const EMPTY: DiagramLayout = {
  width: 0,
  height: 0,
  boxes: new Map(),
  routes: [],
  labels: [],
};
/** Of edges that have nothing to do with the node that is pointed at. */
const DIMMED = 0.2;

const pathOf = (points: Point[]) =>
  `M ${points.map(({ x, y }) => `${x} ${y}`).join(' L ')}`;

export interface DiagramProps {
  /** What the diagram is of, for screen readers and downloads. */
  label: string;
  model: DiagramModel;
  /** The id of the node to point out, such as the entity of the page. */
  rootId?: string;
  height?: number;
  /**
   * A small version, without the toolbar and legend, and without the details
   * of what is pointed at, which would cover most of it.
   */
  compact?: boolean;
}

/** A node or group label that can be focused, and followed if it has a page. */
function Target(props: {
  href?: string;
  label: string;
  describedBy?: string;
  isCurrent?: boolean;
  onActive: (isActive: boolean) => void;
  onFocus: () => void;
  children: ReactNode;
}) {
  const { href, label, describedBy, isCurrent, onActive, onFocus } = props;
  const shared = {
    'aria-label': label,
    'aria-describedby': describedBy,
    'aria-current': isCurrent || undefined,
    onPointerEnter: () => onActive(true),
    onPointerLeave: () => onActive(false),
    onFocus: () => {
      onActive(true);
      onFocus();
    },
    onBlur: () => onActive(false),
    // What has focus is drawn differently instead.
    style: { outline: 'none' },
  };
  return href ? (
    <Link to={href} {...shared}>
      {props.children}
    </Link>
  ) : (
    <g role="img" tabIndex={0} {...shared}>
      {props.children}
    </g>
  );
}

/**
 * Draws resources, the groups they are in and the edges between them. Pan and
 * zoom with the pointer, keyboard or toolbar. The same is there as a list.
 */
export function Diagram(props: DiagramProps) {
  const { label, model: fullModel, rootId, height = 560, compact } = props;
  const hrefOf = useEntityRefLink();
  const id = useId().replace(/\W/g, '');
  const { ref, width } = useElementWidth(960);
  const size = { width, height };

  const [hiddenKinds, setHiddenKinds] = useState<ReadonlySet<GraphEdgeKind>>(
    new Set(),
  );
  const [showMissing, setShowMissing] = useState(true);
  const [isList, setIsList] = useState(false);
  const [active, setActive] = useState<string>();
  const [exportError, setExportError] = useState<string>();

  const model = useMemo(
    () => (showMissing ? fullModel : withoutMissing(fullModel)),
    [fullModel, showMissing],
  );
  const items = useMemo(() => flattenItems(model.items), [model]);
  const isShown = (kind: GraphEdgeKind) => !hiddenKinds.has(kind);

  // Edges that are hidden still count, so that nothing moves.
  const input = JSON.stringify(layoutInputOf(model));
  const { value: laidOut, error } = useAsync(
    async () => ({
      input,
      layout: await layoutDiagram(JSON.parse(input) as LayoutInput),
    }),
    [input],
  );
  // Not the layout of what was shown before.
  const layout = laidOut?.input === input ? laidOut.layout : undefined;
  const { boxes, routes, labels, ...content } = layout ?? EMPTY;
  const { view, reveal, svgProps, ...zoom } = usePanZoom(content, size);

  const allItems = useMemo(() => flattenItems(fullModel.items), [fullModel]);
  const kinds = EDGE_KINDS_IN_ORDER.filter(kind =>
    model.edges.some(
      (edge, index) => edge.kind === kind && (!layout || routes[index]),
    ),
  );
  const risksOf = (item: DiagramItem): Risk[] =>
    item.type === 'node' ? getRisks(item.entity) : [];
  const risks = (Object.keys(RISK_LABELS) as Risk[]).filter(risk =>
    items.some(item => risksOf(item).includes(risk)),
  );

  const drawn = items.flatMap(item => {
    const box = boxes.get(item.id);
    return box ? [{ item, box }] : [];
  });
  const groups = drawn.filter(
    (entry): entry is { item: DiagramGroup; box: Box } =>
      entry.item.type === 'group',
  );
  const nodes = drawn.filter(
    (entry): entry is { item: DiagramNode; box: Box } =>
      entry.item.type === 'node',
  );
  const activeNode = compact
    ? undefined
    : nodes.find(({ item }) => item.id === active);

  const targetProps = (itemId: string, box: Box) => ({
    onActive: (isActive: boolean) =>
      setActive(current => {
        if (isActive) {
          return itemId;
        }
        return current === itemId ? undefined : current;
      }),
    onFocus: () => reveal(box),
  });
  const onExport = (format: ImageFormat) => {
    const svg = svgProps.ref.current;
    if (svg) {
      setExportError(undefined);
      downloadImage(svg, content, format, label).catch(e =>
        setExportError(e.message),
      );
    }
  };

  const list = (
    <DiagramList
      label={label}
      model={{ ...model, edges: model.edges.filter(e => isShown(e.kind)) }}
      hrefOf={hrefOf}
    />
  );
  const drawing = (
    <div ref={ref} style={{ position: 'relative', width: '100%' }}>
      <svg
        {...svgProps}
        role="group"
        aria-label={label}
        aria-busy={!layout}
        width={size.width}
        height={size.height}
        fontFamily="var(--bui-font-regular)"
        onKeyDown={event => {
          if (event.key === 'Escape') {
            setActive(undefined);
          }
          svgProps.onKeyDown(event);
        }}
        style={{
          ...svgProps.style,
          display: 'block',
          background: 'var(--bui-bg-neutral-1)',
          borderRadius: 6,
          userSelect: 'none',
        }}
      >
        <defs>
          {kinds.map(kind => (
            <marker
              key={kind}
              id={`${id}-${kind}`}
              viewBox="0 0 8 8"
              refX={8}
              refY={4}
              markerWidth={8}
              markerHeight={8}
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M 0 0 L 8 4 L 0 8 Z" fill={EDGE_STYLES[kind].color} />
            </marker>
          ))}
        </defs>
        <g
          {...{ [VIEWPORT_ATTRIBUTE]: '' }}
          transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
        >
          {groups.map(({ item, box }) => (
            <GroupBox key={item.id} group={item} box={box} />
          ))}
          {/* The list has these as text. */}
          <g aria-hidden>
            {model.edges.map(({ kind, source, target, label: text }, index) => {
              const route = routes[index];
              const labelBox = labels[index];
              if (!route || !isShown(kind)) {
                return null;
              }
              const { color, dash, hasArrow } = EDGE_STYLES[kind];
              return (
                <g
                  key={`${kind} ${source} ${target}`}
                  opacity={
                    active && source !== active && target !== active
                      ? DIMMED
                      : 1
                  }
                >
                  <path
                    data-edge={kind}
                    d={pathOf(route)}
                    fill="none"
                    stroke={color}
                    strokeWidth={1.5}
                    strokeDasharray={dash}
                    markerEnd={hasArrow ? `url(#${id}-${kind})` : undefined}
                  />
                  {text && labelBox && (
                    <>
                      <rect
                        {...labelBox}
                        rx={4}
                        fill="var(--bui-bg-neutral-1)"
                      />
                      <text
                        x={labelBox.x + labelBox.width / 2}
                        y={labelBox.y + labelBox.height / 2}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={12}
                        fill="var(--bui-fg-primary)"
                      >
                        {text}
                      </text>
                    </>
                  )}
                </g>
              );
            })}
          </g>
          {groups.map(({ item, box }) => {
            const groupLabel = (
              <GroupLabel
                group={item}
                box={box}
                isActive={!!item.ref && item.id === active}
              />
            );
            return item.ref ? (
              <Target
                key={item.id}
                href={hrefOf(item.ref)}
                label={[item.label, item.detail].filter(Boolean).join(', ')}
                isCurrent={item.id === rootId}
                {...targetProps(item.id, box)}
              >
                {groupLabel}
              </Target>
            ) : (
              <g key={item.id}>{groupLabel}</g>
            );
          })}
          {nodes.map(({ item, box }) => {
            const { name, term, location } = describeNode(item);
            const nodeRisks = risksOf(item);
            return (
              <Target
                key={item.id}
                href={item.entity && hrefOf(item.ref)}
                label={[
                  name,
                  term,
                  location,
                  ...nodeRisks.map(risk => RISK_LABELS[risk]),
                ]
                  .filter(Boolean)
                  .join(', ')}
                describedBy={
                  item === activeNode?.item ? `${id}-details` : undefined
                }
                isCurrent={item.id === rootId}
                {...targetProps(item.id, box)}
              >
                <ResourceNode
                  node={item}
                  box={box}
                  risks={nodeRisks}
                  isRoot={item.id === rootId}
                  isActive={item.id === active}
                />
              </Target>
            );
          })}
        </g>
      </svg>
      {!layout && (
        <div style={{ position: 'absolute', inset: 16 }}>
          <Text color="secondary">Drawing…</Text>
        </div>
      )}
      {activeNode && (
        <NodeDetails
          id={`${id}-details`}
          node={activeNode.item}
          box={activeNode.box}
          view={view}
          size={size}
        />
      )}
    </div>
  );

  // Without a layout there is still the list.
  const body = error || isList ? list : drawing;
  if (compact) {
    return body;
  }
  return (
    <Flex direction="column" gap="3">
      <DiagramToolbar
        kinds={kinds}
        hiddenKinds={hiddenKinds}
        onHiddenKindsChange={setHiddenKinds}
        showMissing={
          allItems.some(item => item.type === 'node' && !item.entity)
            ? showMissing
            : undefined
        }
        onShowMissingChange={setShowMissing}
        isList={isList}
        onIsListChange={setIsList}
        zoom={layout && !isList ? zoom : undefined}
        onExport={onExport}
      />
      {error && (
        <Text color="danger">Failed to draw the diagram: {error.message}</Text>
      )}
      {exportError && (
        <Text color="danger">Failed to download: {exportError}</Text>
      )}
      {body}
      {!isList && !error && (
        <DiagramLegend kinds={kinds.filter(isShown)} risks={risks} />
      )}
    </Flex>
  );
}
