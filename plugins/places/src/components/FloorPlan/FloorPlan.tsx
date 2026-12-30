import { ButtonIcon, Flex, Text } from '@backstage/ui';
import {
  Bounds,
  Point,
  getArea,
  getBounds,
  roomToFloor,
} from '@beverts312/backstage-plugin-places-common';
import { RiAddLine, RiFullscreenLine, RiSubtractLine } from '@remixicon/react';
import { ReactNode, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getItemIcon } from './itemIcon';
import { PlanLegend } from './PlanLegend';
import { COLORS, colorOf } from './planColors';
import {
  Box,
  LINE_HEIGHT,
  MARGIN,
  MARKER,
  MAX_ZOOM,
  PixelSize,
  doorPath,
  fitText,
  heightFor,
  overlaps,
  placeLabel,
  spreadMarkers,
  textWidth,
} from './layout';
import { FloorPlanItem, FloorPlanProps, FloorPlanRoom } from './types';
import { useElementWidth } from './useElementWidth';
import { useFillHeight } from './useFillHeight';
import { usePanZoom } from './usePanZoom';

const ICON = 16;
/** In square pixels, so that markers cover up to half of a room. */
const SPACE_PER_MARKER = 2 * MARKER * MARKER;

type DrawnRoom = FloorPlanRoom & { outline: Point[] };

interface PlacedItem {
  /** Unique, also if the same thing is in two rooms. */
  key: string;
  item: FloorPlanItem;
  /** The ref of the room it is in. */
  room?: string;
  label: string;
  /** In the floor's coordinates. */
  position: Point;
}

const pathOf = (points: Point[]) =>
  `M ${points.map(({ x, y }) => `${x} ${y}`).join(' L ')} Z`;

const labelBox = (marker: Point, text: string): Box => ({
  x: marker.x - textWidth(text) / 2,
  y: marker.y + MARKER / 2 + 1,
  width: textWidth(text),
  height: LINE_HEIGHT,
});

/** Text that can be read on top of anything. */
function PlanText(props: {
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

/** A link if it goes somewhere, or else an image with the same label. */
function Target(props: {
  href?: string;
  label: string;
  /** The ref of the room it is, if it is one. */
  room?: string;
  isCurrent?: boolean;
  onActive: (active: boolean) => void;
  onFocus?: () => void;
  children: ReactNode;
}) {
  const { href, label, room, isCurrent, onActive, onFocus, children } = props;
  const hover = {
    onPointerEnter: () => onActive(true),
    onPointerLeave: () => onActive(false),
  };
  if (!href) {
    return (
      <g role="img" aria-label={label} {...hover}>
        {children}
      </g>
    );
  }
  return (
    <Link
      to={href}
      aria-label={label}
      aria-current={isCurrent || undefined}
      data-room={room}
      {...hover}
      onFocus={() => {
        onActive(true);
        onFocus?.();
      }}
      onBlur={() => onActive(false)}
      // What has focus is drawn differently instead.
      style={{ outline: 'none' }}
    >
      {children}
    </Link>
  );
}

function Plan(props: FloorPlanProps & { bounds: Bounds }) {
  const {
    label,
    rooms,
    items = [],
    building,
    highlighted = [],
    layer,
    isFilling,
    bounds,
  } = props;
  const { ref, width } = useElementWidth(640);
  const fillHeight = useFillHeight(width);
  const size = {
    width,
    height: isFilling ? fillHeight : heightFor(bounds, width),
  };
  const plan = usePanZoom(bounds, size);
  const { scale, toPixels, view } = plan;
  // The room or item under the pointer or with focus.
  const [active, setActive] = useState<string>();
  const activate = (key: string) => (isActive: boolean) =>
    setActive(current => {
      if (isActive) {
        return key;
      }
      return current === key ? undefined : current;
    });

  const drawnRooms = rooms
    .filter((room): room is DrawnRoom => Boolean(room.outline))
    .map(room => ({ ...room, pixels: room.outline.map(toPixels) }))
    // So that a patio is on top of the yard that it is in.
    .sort((a, b) =>
      a.isOutdoor && b.isOutdoor ? getArea(b.outline) - getArea(a.outline) : 0,
    );
  const shape = (building?.outlines ?? []).map(outline =>
    outline.map(toPixels),
  );
  const shapeBounds = getBounds(...shape);
  const buildingLabel: Box | undefined =
    (building &&
      shapeBounds &&
      textWidth(building.title) <= shapeBounds.width && {
        x: shapeBounds.x + (shapeBounds.width - textWidth(building.title)) / 2,
        y: shapeBounds.y + (shapeBounds.depth - LINE_HEIGHT) / 2,
        width: textWidth(building.title),
        height: LINE_HEIGHT,
      }) ||
    undefined;

  const everything = useMemo(() => {
    const place = (
      item: FloorPlanItem,
      position: Point | undefined,
      room?: FloorPlanRoom,
    ): PlacedItem[] =>
      position
        ? [
            {
              key: `${room?.ref ?? ''} ${item.ref}`,
              item,
              room: room?.ref,
              label: [
                item.title,
                ...(room ? [`in ${room.title}`] : []),
                ...(item.isMissing ? ['not in the catalog'] : []),
              ].join(', '),
              position,
            },
          ]
        : [];
    return [
      ...rooms.flatMap(room =>
        (room.items ?? []).flatMap(item =>
          place(
            item,
            item.position && room.outline
              ? roomToFloor(item.position, room.outline)
              : undefined,
            room,
          ),
        ),
      ),
      ...items.flatMap(item => place(item, item.position)),
    ];
  }, [rooms, items]);

  // How many items are in each room that has no space for them at this zoom.
  // A room on its own shows them anyway, as there is nowhere else to go.
  const counts = useMemo(() => {
    const drawn = rooms.filter(({ outline }) => outline);
    return new Map(
      (drawn.length > 1 ? drawn : []).flatMap(({ ref: room, outline }) => {
        const count = everything.filter(item => item.room === room).length;
        const space = getArea(outline!) * scale * scale;
        return count > 1 && count * SPACE_PER_MARKER > space
          ? [[room, count] as const]
          : [];
      }),
    );
  }, [rooms, everything, scale]);
  const placed = useMemo(
    () => everything.filter(({ room }) => !room || !counts.has(room)),
    [everything, counts],
  );

  // How far each marker is from its item. It depends on the zoom only, so
  // markers stay put while panning.
  const offsets = useMemo(() => {
    const points = placed.map(({ position }) => ({
      x: position.x * scale,
      y: position.y * scale,
    }));
    // So that a whole marker is in view when everything is.
    const margin = MARGIN - MARKER / 2;
    const within = {
      x: bounds.x * scale - margin,
      y: bounds.y * scale - margin,
      width: bounds.width * scale + 2 * margin,
      height: bounds.depth * scale + 2 * margin,
    };
    return spreadMarkers(points, within).map((marker, i) => ({
      x: marker.x - points[i].x,
      y: marker.y - points[i].y,
    }));
  }, [placed, scale, bounds.x, bounds.y, bounds.width, bounds.depth]);

  const markers = placed.map((entry, i) => {
    const at = toPixels(entry.position);
    return {
      ...entry,
      at,
      marker: { x: at.x + offsets[i].x, y: at.y + offsets[i].y },
    };
  });

  const roomLabels = drawnRooms.flatMap(room => {
    const box = placeLabel(room.pixels, textWidth(room.title));
    if (!box) {
      return [];
    }
    const value = layer?.rooms?.[room.ref]?.value;
    const text = fitText(room.title, box.width);
    if (!text) {
      // A value is never shortened, as it would be a different one.
      return value && textWidth(value) <= box.width
        ? [{ ref: room.ref, box, text: value }]
        : [];
    }
    const lines = [{ ref: room.ref, box, text }];
    const count = counts.get(room.ref);
    const available = Math.max(...room.pixels.map(({ x }) => x)) - box.x;
    const details = [
      ...(value && count ? [`${value} · ${count} items`] : []),
      ...(value ? [value] : []),
      ...(count ? [`${count} items`, String(count)] : []),
    ];
    const detail = details.find(option => textWidth(option) <= available);
    if (detail) {
      lines.push({
        ref: `${room.ref} detail`,
        box: { ...box, y: box.y + LINE_HEIGHT },
        text: detail,
      });
    }
    return lines;
  });
  // Names of items, where there is space for them.
  const taken: Box[] = [
    ...roomLabels.map(({ box }) => box),
    ...(buildingLabel ? [buildingLabel] : []),
    ...markers.map(({ marker }) => ({
      x: marker.x - MARKER / 2,
      y: marker.y - MARKER / 2,
      width: MARKER,
      height: MARKER,
    })),
  ];
  const valueOf = (item: FloorPlanItem) => layer?.items?.[item.ref]?.value;
  const nameOf = (item: FloorPlanItem) =>
    [item.title, valueOf(item)].filter(Boolean).join(' ');
  // Those with a value first, and at least the value if not the name.
  const itemLabels = [
    ...markers.filter(({ item }) => valueOf(item)),
    ...markers.filter(({ item }) => !valueOf(item)),
  ].flatMap(({ key, item, marker }) => {
    const value = valueOf(item);
    const text = [nameOf(item), ...(value ? [value] : [])].find(option => {
      const box = labelBox(marker, option);
      return (
        box.x >= 0 &&
        box.x + box.width <= size.width &&
        box.y + box.height <= size.height &&
        !taken.some(other => overlaps(box, other))
      );
    });
    if (!text) {
      return [];
    }
    taken.push(labelBox(marker, text));
    return [{ key, marker, text }];
  });

  const roomNames = roomLabels.map(({ ref: room, box, text }) => (
    <PlanText key={room} x={box.x} y={box.y}>
      {text}
    </PlanText>
  ));

  // A highlighted room has a color for it, unless a layer gives it another.
  const outlinedRooms = drawnRooms.filter(
    room =>
      room.ref === active || (layer?.rooms && highlighted.includes(room.ref)),
  );
  const activeItem = markers.find(({ key }) => key === active);

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg
        {...plan.svgProps}
        role="group"
        aria-label={label}
        width={size.width}
        height={size.height}
        onKeyDown={plan.onKeyDown}
        style={{
          ...plan.svgProps.style,
          display: 'block',
          background: COLORS.background,
          cursor: view.zoom > 1 ? 'grab' : undefined,
          userSelect: 'none',
        }}
      >
        {drawnRooms.map(room => (
          <Target
            key={room.ref}
            room={room.ref}
            isCurrent={highlighted.includes(room.ref)}
            href={room.href}
            label={[
              room.title,
              ...(counts.has(room.ref)
                ? [`${counts.get(room.ref)} items`]
                : []),
              ...(layer?.rooms?.[room.ref]
                ? [layer.rooms[room.ref].description]
                : []),
            ].join(', ')}
            onActive={activate(room.ref)}
            onFocus={() => {
              const box = getBounds(room.pixels)!;
              const isInView =
                box.x < size.width &&
                box.y < size.height &&
                box.x + box.width > 0 &&
                box.y + box.depth > 0;
              if (!isInView) {
                plan.reveal({
                  x: box.x + box.width / 2,
                  y: box.y + box.depth / 2,
                });
              }
            }}
          >
            <path
              d={pathOf(room.pixels)}
              fill={
                // An active room has another outline too.
                colorOf(layer?.rooms?.[room.ref], layer?.scale) ??
                (room.ref === active || highlighted.includes(room.ref)
                  ? COLORS.activeRoom
                  : COLORS.room)
              }
            />
          </Target>
        ))}

        {/* Above the yards, one of which may go all the way round it. */}
        {shape.length > 0 && (
          <g aria-hidden data-testid="building">
            {shape.map((points, i) => (
              <path
                key={i}
                d={pathOf(points)}
                stroke={COLORS.wall}
                strokeWidth={6}
              />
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
        )}
        {building && buildingLabel && (
          <PlanText
            x={buildingLabel.x + buildingLabel.width / 2}
            y={buildingLabel.y}
            anchor="middle"
          >
            {building.title}
          </PlanText>
        )}

        {/* Above every room, so that none covers another's walls or doors. */}
        <g aria-hidden fill="none" style={{ pointerEvents: 'none' }}>
          {drawnRooms.map(room => (
            <path
              key={room.ref}
              d={pathOf(room.pixels)}
              stroke={room.isOutdoor ? COLORS.detail : COLORS.wall}
              strokeWidth={room.isOutdoor ? 1 : 3}
              strokeDasharray={room.isOutdoor ? '6 4' : undefined}
              strokeLinejoin="round"
            />
          ))}
          {outlinedRooms.map(room => (
            <path
              key={room.ref}
              d={pathOf(room.pixels)}
              stroke={COLORS.active}
              strokeWidth={3}
              strokeLinejoin="round"
            />
          ))}
          {drawnRooms.flatMap(room =>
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

        {/* What has a size, to scale. */}
        <g aria-hidden style={{ pointerEvents: 'none' }}>
          {markers.map(({ key, item, at }) =>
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
                stroke={key === active ? COLORS.active : COLORS.detail}
              />
            ) : null,
          )}
          {/* From markers that were moved to where their item is. */}
          {markers.map(({ key, at, marker }) =>
            at.x !== marker.x || at.y !== marker.y ? (
              <g key={key} data-testid="leader">
                <line
                  x1={at.x}
                  y1={at.y}
                  x2={marker.x}
                  y2={marker.y}
                  stroke={COLORS.detail}
                />
                <circle cx={at.x} cy={at.y} r={2} fill={COLORS.detail} />
              </g>
            ) : null,
          )}
        </g>

        {!layer?.rooms && roomNames}

        {markers.map(({ key, item, label: itemLabel, marker }) => {
          const Icon = getItemIcon(item.ref, item.type);
          const isActive = key === active || highlighted.includes(item.ref);
          const mark = layer?.items?.[item.ref];
          return (
            <Target
              key={key}
              href={item.href}
              label={mark ? `${itemLabel}, ${mark.description}` : itemLabel}
              onActive={activate(key)}
              onFocus={() => plan.reveal(marker)}
            >
              <circle
                cx={marker.x}
                cy={marker.y}
                r={MARKER / 2 - 1}
                fill={
                  colorOf(mark, layer?.scale) ??
                  (isActive ? COLORS.activeRoom : COLORS.background)
                }
                stroke={isActive ? COLORS.active : COLORS.detail}
                strokeWidth={isActive ? 2.5 : 1}
                strokeDasharray={item.isMissing ? '3 3' : undefined}
              />
              <Icon
                x={marker.x - ICON / 2}
                y={marker.y - ICON / 2}
                size={ICON}
                color={COLORS.text}
                aria-hidden
              />
            </Target>
          );
        })}

        {itemLabels.map(({ key, marker, text }) =>
          key === active ? null : (
            <PlanText
              key={key}
              x={marker.x}
              y={labelBox(marker, text).y}
              anchor="middle"
            >
              {text}
            </PlanText>
          ),
        )}
        {/* With values, which markers must not hide. */}
        {layer?.rooms && roomNames}
        {activeItem && (
          <ActiveLabel
            text={nameOf(activeItem.item)}
            marker={activeItem.marker}
            size={size}
          />
        )}
      </svg>
      <Flex mt="2" gap="2" justify="between" align="center">
        {layer ? <PlanLegend layer={layer} /> : <span />}
        <Flex gap="1" role="group" aria-label="Zoom">
          <ButtonIcon
            size="small"
            variant="secondary"
            aria-label="Zoom in"
            icon={<RiAddLine />}
            isDisabled={view.zoom >= MAX_ZOOM}
            onPress={() => plan.zoomBy(1.5)}
          />
          <ButtonIcon
            size="small"
            variant="secondary"
            aria-label="Zoom out"
            icon={<RiSubtractLine />}
            isDisabled={view.zoom <= 1}
            onPress={() => plan.zoomBy(1 / 1.5)}
          />
          <ButtonIcon
            size="small"
            variant="secondary"
            aria-label="Fit to view"
            icon={<RiFullscreenLine />}
            isDisabled={view.zoom <= 1}
            onPress={plan.fit}
          />
        </Flex>
      </Flex>
    </div>
  );
}

/** The name of the item in use, above everything and never cut off. */
function ActiveLabel(props: { text: string; marker: Point; size: PixelSize }) {
  const { text, marker, size } = props;
  const box = labelBox(marker, text);
  const y =
    box.y + box.height > size.height
      ? marker.y - MARKER / 2 - LINE_HEIGHT
      : box.y;
  if (box.x < 0) {
    return (
      <PlanText x={2} y={y}>
        {text}
      </PlanText>
    );
  }
  if (box.x + box.width > size.width) {
    return (
      <PlanText x={size.width - 2} y={y} anchor="end">
        {text}
      </PlanText>
    );
  }
  return (
    <PlanText x={marker.x} y={y} anchor="middle">
      {text}
    </PlanText>
  );
}

/**
 * Draws a floor, or a single room, to scale: walls, doors, windows, and what is
 * there. Outdoor places have no walls, and can be drawn around the shape of
 * their building. Rooms and items link to their pages. It can be zoomed and panned with
 * a mouse, touch or the keyboard.
 *
 * What has no outline or position isn't drawn. Show a {@link FloorPlanList}
 * with it, which has everything.
 *
 * @public
 */
export function FloorPlan(props: FloorPlanProps) {
  const { rooms, items = [], building } = props;
  const bounds = getBounds(
    ...(building?.outlines ?? []),
    ...rooms.map(({ outline }) => outline ?? []),
    items.flatMap(({ position }) => position ?? []),
  );
  if (!bounds) {
    return (
      <Text as="p" color="secondary">
        Nothing is drawn here yet.
      </Text>
    );
  }
  return <Plan {...props} bounds={bounds} />;
}
