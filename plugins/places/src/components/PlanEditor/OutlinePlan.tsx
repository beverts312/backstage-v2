import { Flex } from '@backstage/ui';
import {
  Bounds,
  Opening,
  PlaceUnits,
  Point,
  getArea,
} from '@beverts312/backstage-plugin-places-common';
import {
  KeyboardEvent,
  MouseEvent,
  PointerEvent as ReactPointerEvent,
  Ref,
  SVGAttributes,
  useImperativeHandle,
} from 'react';
import { placeLabel, textWidth } from '../FloorPlan/layout';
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
import { FINGER, PlanPosition, positionOf } from './EditablePlan';
import { distance, middleOf, rectangleOf, sidesOf } from './outlines';
import { useIsCoarse } from './useIsCoarse';

const CORNER = 6;
/** Wider than walls are drawn, so that they can be hit. */
const WALL_HIT = 14;

/** A corner of an outline, the wall that starts there, or a door or window. */
export interface OutlinePart {
  kind: 'corner' | 'wall' | 'opening';
  index: number;
}

/** An outline that isn't finished. */
export interface Drawing {
  /** Of what place. */
  ref: string;
  kind: 'rectangle' | 'corners';
  /** Where it was clicked, or where a rectangle starts. */
  corners: Point[];
  /** Where the pointer is. */
  next?: Point;
  /** Why it can't be finished. */
  problem?: string;
}

const NUMBER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const format = (value: number, unit: string) =>
  `${NUMBER.format(value)} ${unit}`.trim();
export const formatLength = (length: number, units: PlaceUnits | undefined) =>
  format(length, units ?? '');
export const formatArea = (outline: Point[], units: PlaceUnits | undefined) =>
  format(getArea(outline), units ? `${units}²` : '');

export const getDrawnOutline = ({ kind, corners, next }: Drawing): Point[] => {
  if (kind === 'rectangle') {
    return corners.length && next ? rectangleOf(corners[0], next) : [];
  }
  return next ? [...corners, next] : corners;
};

/** Such as `Door 2`, by their order. */
export function openingName(openings: Opening[], index: number) {
  const { type } = openings[index];
  const number = openings
    .slice(0, index + 1)
    .filter(other => other.type === type).length;
  return `${type === 'door' ? 'Door' : 'Window'} ${number}`;
}

/** What makes a shape work as a button, also by keyboard. */
const buttonProps = (
  label: string,
  isPressed: boolean,
  onPress: () => void,
): SVGAttributes<SVGElement> => ({
  role: 'button',
  tabIndex: 0,
  'aria-label': label,
  'aria-pressed': isPressed,
  onClick: (event: MouseEvent) => {
    event.stopPropagation();
    onPress();
  },
  onKeyDown: (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onPress();
    }
  },
});

/** How long each side is, and the area, on the plan. */
function Measurements(props: {
  /** Whether the last corner is joined to the first. */
  isClosed: boolean;
  outline: Point[];
  units?: PlaceUnits;
  toPixels: (point: Point) => Point;
}) {
  const { isClosed, outline, units, toPixels } = props;
  const sides = sidesOf(outline).slice(0, isClosed ? undefined : -1);
  return (
    <>
      {sides.map(([from, to], i) => {
        const text = formatLength(distance(from, to), units);
        const [start, end] = [toPixels(from), toPixels(to)];
        const at = middleOf(start, end);
        return distance(start, end) > Math.min(textWidth(text), 24) ? (
          <PlanText key={i} x={at.x} y={at.y - 8} anchor="middle">
            {text}
          </PlanText>
        ) : null;
      })}
    </>
  );
}

/** A plan on which rooms can be drawn, moved and reshaped. */
export function OutlinePlan(props: {
  positionRef: Ref<PlanPosition>;
  label: string;
  view: EditorView;
  bounds: Bounds;
  units?: PlaceUnits;
  /** Only to see where they are. */
  items: EditorItem[];
  selected?: string;
  part?: OutlinePart;
  drawing?: Drawing;
  onSelect: (ref: string | undefined, part?: OutlinePart) => void;
  /** Of a whole room, or of a part of the selected one. */
  onDrag: (event: ReactPointerEvent, ref: string, part?: OutlinePart) => void;
  onDraw: {
    down: (event: ReactPointerEvent) => void;
    move: (event: ReactPointerEvent) => void;
    click: (event: MouseEvent) => void;
  };
}) {
  const { positionRef, label, view, bounds, units, items } = props;
  const { selected, part, drawing, onSelect, onDrag, onDraw } = props;
  const isCoarse = useIsCoarse();
  const { ref, width } = useElementWidth(640);
  const size = { width, height: useFillHeight(width) };
  const plan = usePanZoom(bounds, size);
  const { scale, toPixels, toFloor } = plan;
  useImperativeHandle(positionRef, () => ({ toFloor, scale }));

  const rooms = getDrawnRooms(view.rooms, toPixels);
  const canChange = (roomRef: string) => view.drawable?.includes(roomRef);
  const current = drawing
    ? undefined
    : rooms.find(room => room.ref === selected && canChange(room.ref));
  // The selected one is on top of those that it overlaps, but not of a patio in it.
  const stacked = [...rooms].sort(
    (a, b) =>
      Number(!a.isOutdoor && a.ref === selected) -
      Number(!b.isOutdoor && b.ref === selected),
  );
  const shape = (view.building?.outlines ?? []).map(outline =>
    outline.map(toPixels),
  );
  const drawn = drawing && getDrawnOutline(drawing);
  const isPart = (kind: OutlinePart['kind'], index: number) =>
    part?.kind === kind && part.index === index;
  /**
   * How far around a corner a finger can hit it. Less in a small room, or there
   * would be nothing left of its walls and floor. It can be zoomed in.
   */
  const finger = current
    ? Math.min(
        FINGER,
        ...sidesOf(current.pixels).map(([a, b]) => distance(a, b) / 4),
      )
    : FINGER;
  const cornerHit = isCoarse ? Math.max(finger, CORNER) : CORNER;
  const wallHit = isCoarse ? Math.max(finger * 1.5, WALL_HIT) : WALL_HIT;
  const startDrag = (
    event: ReactPointerEvent,
    roomRef: string,
    dragged?: OutlinePart,
  ) => {
    // A finger selects first, and otherwise moves the plan or the page.
    if (event.pointerType === 'touch' && roomRef !== selected) {
      return;
    }
    // Or the plan would move with it.
    event.stopPropagation();
    onDrag(event, roomRef, dragged);
  };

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
        {stacked.map(room =>
          canChange(room.ref) ? (
            <path
              key={room.ref}
              {...buttonProps(
                `${room.title}, on the plan`,
                room.ref === selected,
                () => onSelect(room.ref),
              )}
              data-draggable={room.ref === selected || undefined}
              d={pathOf(room.pixels)}
              fill={room.ref === selected ? COLORS.activeRoom : COLORS.room}
              style={{
                cursor: 'move',
                touchAction: room.ref === selected ? 'none' : undefined,
              }}
              onPointerDown={event => startDrag(event, room.ref)}
            />
          ) : (
            <path
              key={room.ref}
              aria-hidden
              d={pathOf(room.pixels)}
              fill={COLORS.room}
            />
          ),
        )}
        {/* A yard can go on under the house, and be dragged from there. */}
        <g style={{ pointerEvents: 'none' }}>
          <BuildingShape shape={shape} />
        </g>
        <Walls
          rooms={rooms}
          outlined={current ? [current] : []}
          toPixels={toPixels}
        />
        <g aria-hidden style={{ pointerEvents: 'none' }}>
          {items.map(entry => {
            const position = positionOf(entry);
            const at = position && toPixels(position);
            return at ? (
              <circle
                key={entry.key}
                cx={at.x}
                cy={at.y}
                r={3}
                fill={COLORS.detail}
              />
            ) : null;
          })}
        </g>
        {rooms.map(room => {
          const box = placeLabel(room.pixels, textWidth(room.title));
          return box && box.width >= textWidth(room.title) ? (
            <PlanText key={room.ref} x={box.x} y={box.y}>
              {room.title}
            </PlanText>
          ) : null;
        })}

        {current && (
          <g>
            {sidesOf(current.pixels).map(([from, to], index) => (
              <line
                key={index}
                {...buttonProps(
                  `Wall ${index + 1} of ${current.title}`,
                  isPart('wall', index),
                  () => onSelect(current.ref, { kind: 'wall', index }),
                )}
                data-part={isPart('wall', index)}
                data-draggable
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={COLORS.active}
                strokeOpacity={isPart('wall', index) ? 0.5 : 0}
                strokeWidth={wallHit}
                pointerEvents="stroke"
                style={{ cursor: 'move', touchAction: 'none' }}
                onPointerDown={event =>
                  startDrag(event, current.ref, { kind: 'wall', index })
                }
              />
            ))}
            {(current.openings ?? []).map(({ type, ...opening }, index) => {
              const [from, to] = [toPixels(opening.from), toPixels(opening.to)];
              return (
                <line
                  key={index}
                  {...buttonProps(
                    `${openingName(current.openings!, index)} of ${
                      current.title
                    }`,
                    isPart('opening', index),
                    () => onSelect(current.ref, { kind: 'opening', index }),
                  )}
                  data-part={isPart('opening', index)}
                  data-draggable
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={COLORS.active}
                  strokeOpacity={isPart('opening', index) ? 0.7 : 0.25}
                  strokeWidth={wallHit}
                  pointerEvents="stroke"
                  style={{ cursor: 'move', touchAction: 'none' }}
                  onPointerDown={event =>
                    startDrag(event, current.ref, { kind: 'opening', index })
                  }
                />
              );
            })}
            <Measurements
              isClosed
              outline={current.outline}
              units={units}
              toPixels={toPixels}
            />
            {current.pixels.map((at, index) => (
              <g
                key={index}
                {...buttonProps(
                  `Corner ${index + 1} of ${current.title}`,
                  isPart('corner', index),
                  () => onSelect(current.ref, { kind: 'corner', index }),
                )}
                data-part={isPart('corner', index)}
                data-draggable
                style={{ cursor: 'move', touchAction: 'none' }}
                onPointerDown={event =>
                  startDrag(event, current.ref, { kind: 'corner', index })
                }
              >
                {cornerHit > CORNER && (
                  <circle
                    cx={at.x}
                    cy={at.y}
                    r={cornerHit}
                    fill="transparent"
                  />
                )}
                <circle
                  cx={at.x}
                  cy={at.y}
                  r={isPart('corner', index) ? CORNER + 2 : CORNER}
                  fill={COLORS.active}
                  stroke={COLORS.background}
                  strokeWidth={2}
                />
              </g>
            ))}
          </g>
        )}

        {drawing && drawn && (
          <g aria-hidden>
            {drawn.length > 0 && (
              <path
                data-testid="drawing"
                d={pathOf(drawn.map(toPixels))}
                fill={COLORS.activeRoom}
                fillOpacity={0.5}
                stroke={COLORS.active}
                strokeWidth={2}
              />
            )}
            {drawn.map(toPixels).map((at, i) => (
              <circle key={i} cx={at.x} cy={at.y} r={4} fill={COLORS.active} />
            ))}
            {drawn.length > 1 && (
              <Measurements
                isClosed={drawing.kind === 'rectangle'}
                outline={drawn}
                units={units}
                toPixels={toPixels}
              />
            )}
            {/* On top of the rooms, which can't be selected meanwhile. */}
            <rect
              data-testid="canvas"
              data-draggable
              width={size.width}
              height={size.height}
              fill="transparent"
              style={{ cursor: 'crosshair', touchAction: 'none' }}
              onPointerDown={event => {
                // Between clicks, the plan can still be moved and zoomed.
                if (drawing.kind === 'rectangle') {
                  event.stopPropagation();
                  onDraw.down(event);
                }
              }}
              onPointerMove={onDraw.move}
              onClick={event => {
                event.stopPropagation();
                onDraw.click(event);
              }}
            />
          </g>
        )}
      </svg>
      <Flex mt="2" justify="end">
        <ZoomButtons plan={plan} />
      </Flex>
    </div>
  );
}
