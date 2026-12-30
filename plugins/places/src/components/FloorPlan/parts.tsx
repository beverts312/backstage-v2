import { ButtonIcon, Flex } from '@backstage/ui';
import { Point, getArea } from '@beverts312/backstage-plugin-places-common';
import { RiAddLine, RiFullscreenLine, RiSubtractLine } from '@remixicon/react';
import { LINE_HEIGHT, MAX_ZOOM, doorPath } from './layout';
import { COLORS } from './planColors';
import { FloorPlanRoom } from './types';
import { usePanZoom } from './usePanZoom';

/** A room with an outline, which is also in pixels. */
export type DrawnRoom = FloorPlanRoom & { outline: Point[]; pixels: Point[] };

type PanZoom = ReturnType<typeof usePanZoom>;

export const pathOf = (points: Point[]) =>
  `M ${points.map(({ x, y }) => `${x} ${y}`).join(' L ')} Z`;

export const getDrawnRooms = (
  rooms: FloorPlanRoom[],
  toPixels: PanZoom['toPixels'],
): DrawnRoom[] =>
  rooms
    .flatMap(({ outline, ...room }) =>
      outline ? [{ ...room, outline, pixels: outline.map(toPixels) }] : [],
    )
    // So that a patio is on top of the yard that it is in.
    .sort((a, b) =>
      a.isOutdoor && b.isOutdoor ? getArea(b.outline) - getArea(a.outline) : 0,
    );

/** Text that can be read on top of anything. */
export function PlanText(props: {
  x: number;
  y: number;
  anchor?: 'start' | 'middle' | 'end';
  children: string;
}) {
  return (
    <text
      x={props.x}
      // Its middle, a little lower as most letters have nothing below.
      y={props.y + LINE_HEIGHT / 2 + 4}
      textAnchor={props.anchor ?? 'start'}
      fontSize={12}
      fill={COLORS.text}
      stroke={COLORS.background}
      strokeWidth={3}
      strokeLinejoin="round"
      aria-hidden
      style={{ paintOrder: 'stroke', pointerEvents: 'none' }}
    >
      {props.children}
    </text>
  );
}

/** The building that outdoor places are around, from its rooms in pixels. */
export function BuildingShape({ shape }: { shape: Point[][] }) {
  return shape.length > 0 ? (
    <g aria-hidden data-testid="building">
      {shape.map((points, i) => (
        <path key={i} d={pathOf(points)} stroke={COLORS.wall} strokeWidth={6} />
      ))}
      {/* Covers the walls between rooms, and the seams there. */}
      {shape.map((points, i) => (
        <path
          key={i}
          d={pathOf(points)}
          fill={COLORS.building}
          stroke={COLORS.building}
          strokeWidth={2}
        />
      ))}
    </g>
  ) : null;
}

/** Of all rooms at once, so that none covers another's walls or doors. */
export function Walls(props: {
  rooms: DrawnRoom[];
  /** Those with an outline that stands out. */
  outlined?: DrawnRoom[];
  toPixels: PanZoom['toPixels'];
}) {
  const { rooms, outlined = [], toPixels } = props;
  return (
    <g aria-hidden fill="none" style={{ pointerEvents: 'none' }}>
      {rooms.map(room => (
        <path
          key={room.ref}
          d={pathOf(room.pixels)}
          stroke={room.isOutdoor ? COLORS.detail : COLORS.wall}
          strokeWidth={room.isOutdoor ? 1 : 3}
          strokeDasharray={room.isOutdoor ? '6 4' : undefined}
          strokeLinejoin="round"
        />
      ))}
      {outlined.map(room => (
        <path
          key={room.ref}
          d={pathOf(room.pixels)}
          stroke={COLORS.active}
          strokeWidth={3}
          strokeLinejoin="round"
        />
      ))}
      {rooms.flatMap(room =>
        (room.openings ?? []).map((opening, i) => {
          const from = toPixels(opening.from);
          const to = toPixels(opening.to);
          const line = { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
          return (
            <g key={`${room.ref} ${i}`} data-testid={opening.type}>
              <line {...line} stroke={COLORS.background} strokeWidth={5} />
              {opening.type === 'door' ? (
                <path
                  d={doorPath(from, to, room.pixels)}
                  stroke={COLORS.detail}
                />
              ) : (
                <line {...line} stroke={COLORS.active} strokeWidth={2} />
              )}
            </g>
          );
        }),
      )}
    </g>
  );
}

export function ZoomButtons({ plan }: { plan: PanZoom }) {
  const { zoom } = plan.view;
  return (
    <Flex gap="1" role="group" aria-label="Zoom">
      <ButtonIcon
        size="small"
        variant="secondary"
        aria-label="Zoom in"
        icon={<RiAddLine />}
        isDisabled={zoom >= MAX_ZOOM}
        onPress={() => plan.zoomBy(1.5)}
      />
      <ButtonIcon
        size="small"
        variant="secondary"
        aria-label="Zoom out"
        icon={<RiSubtractLine />}
        isDisabled={zoom <= 1}
        onPress={() => plan.zoomBy(1 / 1.5)}
      />
      <ButtonIcon
        size="small"
        variant="secondary"
        aria-label="Fit to view"
        icon={<RiFullscreenLine />}
        isDisabled={zoom <= 1}
        onPress={plan.fit}
      />
    </Flex>
  );
}
