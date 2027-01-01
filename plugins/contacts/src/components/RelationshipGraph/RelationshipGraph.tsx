import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import { ButtonIcon, Flex } from '@backstage/ui';
import { RiAddLine, RiFullscreenLine, RiSubtractLine } from '@remixicon/react';
import { KeyboardEvent, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { GraphNode, RelationshipGraph as Graph } from '../../relationshipGraph';
import {
  Box,
  layoutRelationships,
  MAX_LABEL_LENGTH,
} from '../../relationshipLayout';
import { useElementWidth } from './useElementWidth';
import { usePanZoom } from './usePanZoom';
import { View } from './view';

const MIN_HEIGHT = 320;
const MAX_HEIGHT = 640;
/** As many characters as fit. The whole name is in the tooltip. */
const MAX_NAME_LENGTH = 24;

const shorten = (text: string, maxLength: number) => {
  const characters = [...text];
  return characters.length > maxLength
    ? `${characters.slice(0, maxLength - 1).join('')}…`
    : text;
};

const TOGGLE = { width: 32, height: 20 };

/** On the corner of a person, to show or hide whom they know. */
function ToggleButton(props: {
  person: GraphNode;
  box: Box;
  onFocus: () => void;
  onToggle: () => void;
}) {
  const { person, box, onFocus, onToggle } = props;
  const { name, isExpanded, hiddenCount } = person;
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`Relationships of ${name}`}
      aria-expanded={isExpanded}
      transform={`translate(${box.width - 22} ${-TOGGLE.height / 2})`}
      style={{ cursor: 'pointer' }}
      onFocus={onFocus}
      // Focus would pan to them, and the click then miss the button.
      onMouseDown={event => event.preventDefault()}
      onClick={onToggle}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onToggle();
        }
      }}
    >
      <title>
        {isExpanded
          ? `Hide whom ${name} knows`
          : `Show whom ${name} knows (${hiddenCount} more)`}
      </title>
      {/* Easier to hit than what is drawn. */}
      <rect x={-6} y={-6} width={44} height={32} fill="transparent" />
      <rect
        {...TOGGLE}
        rx={TOGGLE.height / 2}
        fill="var(--bui-bg-app)"
        stroke="var(--bui-fg-secondary)"
      />
      <text
        x={TOGGLE.width / 2}
        y={TOGGLE.height / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={12}
        fill="var(--bui-fg-primary)"
      >
        {isExpanded ? '−' : `+${hiddenCount}`}
      </text>
    </g>
  );
}

function PersonNode(props: {
  person: GraphNode;
  box: Box;
  onFocus: () => void;
  onToggle: () => void;
}) {
  const { person, box, onFocus, onToggle } = props;
  const { id, name, isSelf, isInCatalog } = person;
  const linkTo = useEntityRefLink();
  const title = isSelf ? `${name} (you)` : name;
  const content = (
    <>
      <title>{isInCatalog ? title : `${title} (not in the catalog)`}</title>
      <rect
        width={box.width}
        height={box.height}
        rx={8}
        fill={isSelf ? 'var(--bui-accent-bg)' : 'var(--bui-bg-neutral-2)'}
        stroke="var(--bui-border-2)"
        strokeDasharray={isInCatalog ? undefined : 4}
      />
      <text
        x={box.width / 2}
        y={box.height / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={14}
        fontWeight={isSelf ? 'bold' : undefined}
        fill={isSelf ? 'var(--bui-accent-fg)' : 'var(--bui-fg-primary)'}
      >
        {shorten(title, MAX_NAME_LENGTH)}
      </text>
    </>
  );
  return (
    <g transform={`translate(${box.x} ${box.y})`}>
      {isInCatalog ? (
        <Link to={linkTo(id)} aria-label={title} onFocus={onFocus}>
          {content}
        </Link>
      ) : (
        content
      )}
      {!isSelf && (person.isExpanded || person.hiddenCount > 0) && (
        <ToggleButton
          person={person}
          box={box}
          onFocus={onFocus}
          onToggle={onToggle}
        />
      )}
    </g>
  );
}

/**
 * Draws the user in the middle, and the others by what they are to them. Pan
 * and zoom with the pointer, keyboard or buttons.
 */
export function RelationshipGraph(props: {
  graph: Graph;
  /** Shows or hides whom someone knows. */
  onToggle: (id: string) => void;
}) {
  const { graph, onToggle } = props;
  const arrowId = useId();
  const { boxes, edges, ...content } = useMemo(
    () => layoutRelationships(graph),
    [graph],
  );
  const { ref, width } = useElementWidth(960);
  const height = Math.min(
    MAX_HEIGHT,
    Math.max(MIN_HEIGHT, content.height + 32),
  );
  const { view, reveal, follow, svgProps, ...zoom } = usePanZoom(content, {
    width,
    height,
  });

  // Others make room for who is new, but the one that was pressed stays put if it can.
  const toggled = useRef<{ id: string; boxes: Map<string, Box>; view: View }>();
  const followRef = useRef(follow);
  followRef.current = follow;
  useLayoutEffect(() => {
    const before = toggled.current;
    const after = before && boxes.get(before.id);
    toggled.current = undefined;
    if (before && after) {
      const added = [...boxes].filter(([id]) => !before.boxes.has(id));
      followRef.current(
        before.view,
        before.boxes.get(before.id)!,
        after,
        added.map(([, box]) => box),
      );
    }
  }, [boxes]);

  return (
    <Flex direction="column" gap="2">
      <Flex gap="1" justify="end">
        <ButtonIcon
          variant="secondary"
          size="small"
          aria-label="Zoom in"
          icon={<RiAddLine />}
          isDisabled={!zoom.canZoomIn}
          onPress={zoom.zoomIn}
        />
        <ButtonIcon
          variant="secondary"
          size="small"
          aria-label="Zoom out"
          icon={<RiSubtractLine />}
          isDisabled={!zoom.canZoomOut}
          onPress={zoom.zoomOut}
        />
        <ButtonIcon
          variant="secondary"
          size="small"
          aria-label="Show all"
          icon={<RiFullscreenLine />}
          isDisabled={!zoom.canZoomOut}
          onPress={zoom.fit}
        />
      </Flex>
      <div ref={ref} style={{ width: '100%' }}>
        <svg
          {...svgProps}
          role="group"
          aria-label="Relationship graph"
          width={width}
          height={height}
          fontFamily="var(--bui-font-regular)"
          style={{ ...svgProps.style, display: 'block', userSelect: 'none' }}
        >
          <defs>
            <marker
              id={arrowId}
              viewBox="0 0 8 8"
              refX={8}
              refY={4}
              markerWidth={8}
              markerHeight={8}
              markerUnits="userSpaceOnUse"
              // Points away from the line at its start too.
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 8 4 L 0 8 Z" fill="var(--bui-fg-secondary)" />
            </marker>
          </defs>
          <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
            {edges.map(({ path }, index) => (
              <path
                key={`${graph.edges[index].from} ${graph.edges[index].to}`}
                d={path}
                fill="none"
                stroke="var(--bui-fg-secondary)"
                strokeOpacity={0.6}
                // Spouses are the same to each other.
                markerStart={
                  graph.edges[index].types.includes('spouse')
                    ? `url(#${arrowId})`
                    : undefined
                }
                markerEnd={`url(#${arrowId})`}
              />
            ))}
            {graph.nodes.map(person => {
              const box = boxes.get(person.id)!;
              return (
                <PersonNode
                  key={person.id}
                  person={person}
                  box={box}
                  onFocus={() => reveal(box)}
                  onToggle={() => {
                    toggled.current = { id: person.id, boxes, view };
                    onToggle(person.id);
                  }}
                />
              );
            })}
            {edges.map(({ label }, index) => {
              const { from, to, label: text, details } = graph.edges[index];
              const shown = shorten(text, MAX_LABEL_LENGTH);
              return (
                <text
                  key={`${from} ${to}`}
                  {...label}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={12}
                  fill="var(--bui-fg-secondary)"
                  // So that the line doesn't go through the letters.
                  stroke="var(--bui-bg-app)"
                  strokeWidth={6}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                >
                  {(details || shown !== text) && (
                    <title>{details ?? text}</title>
                  )}
                  {shown}
                </text>
              );
            })}
          </g>
        </svg>
      </div>
    </Flex>
  );
}
