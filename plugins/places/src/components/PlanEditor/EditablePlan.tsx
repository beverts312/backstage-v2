import { Flex } from '@backstage/ui';
import {
  Bounds,
  Point,
  getBounds,
  roomToFloor,
} from '@beverts312/backstage-plugin-places-common';
import {
  PointerEvent as ReactPointerEvent,
  Ref,
  useImperativeHandle,
} from 'react';
import { getItemIcon } from '../FloorPlan/itemIcon';
import { Box, LINE_HEIGHT, overlaps, textWidth } from '../FloorPlan/layout';
import {
  BuildingShape,
  PlanText,
  Walls,
  ZoomButtons,
  getDrawnRooms,
  pathOf,
} from '../FloorPlan/parts';
import { COLORS } from '../FloorPlan/planColors';
import { useElementWidth } from '../FloorPlan/useElementWidth';
import { useFillHeight } from '../FloorPlan/useFillHeight';
import { usePanZoom } from '../FloorPlan/usePanZoom';
import { EditorItem, EditorView } from './draft';
import { useIsCoarse } from './useIsCoarse';

/** Smaller than on the plan, as they don't make way for each other here. */
const MARKER = 24;
const ICON = 14;
const HANDLE = 6;
/** How far around something a finger can hit it. */
export const FINGER = 22;
const REFUSED = 'var(--bui-fg-negative)';

export type Handle = 'size' | 'rotation';

/** To turn pointers into places on the floor, as the plan is now. */
export interface PlanPosition {
  toFloor: ReturnType<typeof usePanZoom>['toFloor'];
  /** Pixels per unit. */
  scale: number;
}

/** Where the middle of something is on the floor, if it is on the plan. */
export const positionOf = ({ item, room }: EditorItem): Point | undefined => {
  if (!item.position || (room && !room.outline)) {
    return undefined;
  }
  return room ? roomToFloor(item.position, room.outline!) : item.position;
};

const turn = ({ x, y }: Point, degrees: number): Point => {
  const angle = (degrees * Math.PI) / 180;
  return {
    x: x * Math.cos(angle) - y * Math.sin(angle),
    y: x * Math.sin(angle) + y * Math.cos(angle),
  };
};

/** A plan on which things can be selected and dragged. */
export function EditablePlan(props: {
  positionRef: Ref<PlanPosition>;
  label: string;
  view: EditorView;
  bounds: Bounds;
  items: EditorItem[];
  selected?: string;
  /** The key of what is dragged to where it can't be, and where that is. */
  refused?: { key: string; at: Point };
  onSelect: (key: string | undefined) => void;
  /** Not for a finger on what isn't selected, which moves the plan or the page. */
  onDrag: (event: ReactPointerEvent, item: EditorItem, at: Point) => void;
  onDragHandle: (
    event: ReactPointerEvent,
    item: EditorItem,
    handle: Handle,
  ) => void;
}) {
  const {
    positionRef,
    label,
    view,
    bounds,
    items,
    selected,
    refused,
    onSelect,
    onDrag,
    onDragHandle,
  } = props;
  const isCoarse = useIsCoarse();
  const { ref, width } = useElementWidth(640);
  const size = { width, height: useFillHeight(width) };
  const plan = usePanZoom(bounds, size);
  const { scale, toPixels, toFloor } = plan;
  useImperativeHandle(positionRef, () => ({ toFloor, scale }));

  const rooms = getDrawnRooms(view.rooms, toPixels);
  const shape = (view.building?.outlines ?? []).map(outline =>
    outline.map(toPixels),
  );
  const markers = items
    .flatMap(entry => {
      const isRefused = refused?.key === entry.key;
      const position = isRefused ? refused.at : positionOf(entry);
      return position
        ? [{ entry, position, at: toPixels(position), isRefused }]
        : [];
    })
    // What is selected is on top, so that it can be dragged.
    .sort(
      (a, b) =>
        Number(a.entry.key === selected) - Number(b.entry.key === selected),
    );
  const current = markers.find(({ entry }) => entry.key === selected);

  const boxOf = (at: Point, text: string): Box => ({
    x: at.x - textWidth(text) / 2,
    y: at.y + MARKER / 2 + 1,
    width: textWidth(text),
    height: LINE_HEIGHT,
  });
  const taken: Box[] = markers.map(({ at }) => ({
    x: at.x - MARKER / 2,
    y: at.y - MARKER / 2,
    width: MARKER,
    height: MARKER,
  }));
  // The selected one always has its name, and others where there is space.
  const names = [...markers].reverse().filter(({ entry, at }) => {
    const box = boxOf(at, entry.item.title);
    const isShown =
      entry.key === selected || !taken.some(other => overlaps(box, other));
    if (isShown) {
      taken.push(box);
    }
    return isShown;
  });
  const roomNames = rooms.flatMap(room => {
    const corner = getBounds(room.pixels)!;
    const box: Box = {
      x: corner.x + 6,
      y: corner.y + 6,
      width: textWidth(room.title),
      height: LINE_HEIGHT,
    };
    return box.width <= corner.width - 12 &&
      !taken.some(other => overlaps(box, other))
      ? [{ room, box }]
      : [];
  });

  const handles =
    current && !current.isRefused
      ? (() => {
          const { size: itemSize, rotation = 0 } = current.entry.item;
          // Never under the marker, or under the same finger.
          const nearest = isCoarse ? FINGER * 1.5 : MARKER * 0.7;
          const half = {
            x: Math.max(((itemSize?.width ?? 0) * scale) / 2, nearest),
            y: Math.max(((itemSize?.depth ?? 0) * scale) / 2, nearest),
          };
          const put = (point: Point) => {
            const turned = turn(point, rotation);
            return { x: current.at.x + turned.x, y: current.at.y + turned.y };
          };
          return {
            size: put(half),
            // Without a size, there is nothing to see of it.
            rotation:
              itemSize && put({ x: 0, y: -half.y - (isCoarse ? 40 : 22) }),
          };
        })()
      : undefined;

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg
        {...plan.svgProps}
        role="group"
        aria-label={label}
        width={size.width}
        height={size.height}
        onKeyDown={plan.onKeyDown}
        onClick={() => onSelect(undefined)}
        style={{
          ...plan.svgProps.style,
          display: 'block',
          background: COLORS.background,
          cursor: plan.view.zoom > 1 ? 'grab' : undefined,
          userSelect: 'none',
        }}
      >
        {rooms.map(room => (
          <path
            key={room.ref}
            aria-hidden
            d={pathOf(room.pixels)}
            fill={
              current?.entry.placeRef === room.ref
                ? COLORS.activeRoom
                : COLORS.room
            }
          />
        ))}
        <BuildingShape shape={shape} />
        <Walls rooms={rooms} toPixels={toPixels} />
        {roomNames.map(({ room, box }) => (
          <PlanText key={room.ref} x={box.x} y={box.y}>
            {room.title}
          </PlanText>
        ))}

        <g aria-hidden style={{ pointerEvents: 'none' }}>
          {markers.map(({ entry: { key, item }, at, isRefused }) =>
            item.size ? (
              <rect
                key={key}
                data-testid="footprint"
                x={at.x - (item.size.width * scale) / 2}
                y={at.y - (item.size.depth * scale) / 2}
                width={item.size.width * scale}
                height={item.size.depth * scale}
                rx={3}
                transform={`rotate(${item.rotation ?? 0} ${at.x} ${at.y})`}
                fill={COLORS.background}
                fillOpacity={0.7}
                stroke={
                  // eslint-disable-next-line no-nested-ternary
                  isRefused
                    ? REFUSED
                    : key === selected
                    ? COLORS.active
                    : COLORS.detail
                }
              />
            ) : null,
          )}
        </g>

        {markers.map(({ entry, position, at, isRefused }) => {
          const { key, item } = entry;
          const Icon = getItemIcon(item.ref, item.type);
          const isSelected = key === selected;
          const ring = isSelected ? COLORS.active : COLORS.detail;
          return (
            <g
              key={key}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              data-draggable={isSelected || undefined}
              aria-label={`${item.title}, in ${entry.placeTitle}`}
              style={{
                cursor: 'move',
                touchAction: isSelected ? 'none' : undefined,
              }}
              onPointerDown={event => {
                if (event.pointerType === 'touch' && !isSelected) {
                  return;
                }
                // Or the plan would move with it.
                event.stopPropagation();
                onSelect(key);
                onDrag(event, entry, position);
              }}
              onClick={event => {
                event.stopPropagation();
                onSelect(key);
              }}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(key);
                }
              }}
            >
              <circle
                cx={at.x}
                cy={at.y}
                r={MARKER / 2 - 1}
                fill={isSelected ? COLORS.activeRoom : COLORS.background}
                stroke={isRefused ? REFUSED : ring}
                strokeWidth={isSelected ? 2.5 : 1}
              />
              {isCoarse && (
                <circle cx={at.x} cy={at.y} r={FINGER} fill="transparent" />
              )}
              <Icon
                x={at.x - ICON / 2}
                y={at.y - ICON / 2}
                size={ICON}
                color={COLORS.text}
                aria-hidden
              />
            </g>
          );
        })}
        {names.map(({ entry, at }) => (
          <PlanText
            key={entry.key}
            x={at.x}
            y={boxOf(at, entry.item.title).y}
            anchor="middle"
          >
            {entry.item.title}
          </PlanText>
        ))}

        {/* Only for pointers. The fields beside the plan do the same. */}
        {current && handles && (
          <g aria-hidden onClick={event => event.stopPropagation()}>
            {handles.rotation && (
              <line
                x1={current.at.x}
                y1={current.at.y}
                x2={handles.rotation.x}
                y2={handles.rotation.y}
                stroke={COLORS.active}
                strokeDasharray="3 3"
                style={{ pointerEvents: 'none' }}
              />
            )}
            {(['size', 'rotation'] as const).map(handle => {
              const at = handles[handle];
              return at ? (
                <g
                  key={handle}
                  data-testid={`${handle}-handle`}
                  data-draggable
                  style={{
                    cursor: handle === 'size' ? 'nwse-resize' : 'grab',
                    touchAction: 'none',
                  }}
                  onPointerDown={event => {
                    event.stopPropagation();
                    onDragHandle(event, current.entry, handle);
                  }}
                >
                  {isCoarse && (
                    <circle cx={at.x} cy={at.y} r={FINGER} fill="transparent" />
                  )}
                  <circle
                    cx={at.x}
                    cy={at.y}
                    r={isCoarse ? HANDLE + 3 : HANDLE}
                    fill={COLORS.active}
                    stroke={COLORS.background}
                    strokeWidth={2}
                  />
                </g>
              ) : null;
            })}
          </g>
        )}
      </svg>
      <Flex mt="2" justify="end">
        <ZoomButtons plan={plan} />
      </Flex>
    </div>
  );
}
