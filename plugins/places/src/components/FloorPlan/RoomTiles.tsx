import { Flex, Text } from '@backstage/ui';
import {
  PlanLayerData,
  PlanMark,
} from '@beverts312/backstage-plugin-places-react';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PlanLegend } from './PlanLegend';
import { getItemIcon } from './itemIcon';
import { COLORS, colorOf } from './planColors';
import { FloorPlanItem, FloorPlanProps } from './types';

const MARKER = 24;

function Item(props: {
  item: FloorPlanItem;
  /** The title of the room it is in. */
  room?: string;
  mark?: PlanMark;
  scale?: PlanLayerData['scale'];
}) {
  const { item, room, mark, scale } = props;
  const Icon = getItemIcon(item.ref, item.type);
  const label = [
    item.title,
    ...(room ? [`in ${room}`] : []),
    ...(item.isMissing ? ['not in the catalog'] : []),
    ...(mark ? [mark.description] : []),
  ].join(', ');
  const content = (
    <Flex align="center" gap="2" aria-hidden>
      <span
        style={{
          boxSizing: 'border-box',
          width: MARKER,
          height: MARKER,
          flexShrink: 0,
          display: 'grid',
          placeItems: 'center',
          borderRadius: '50%',
          border: `1px ${item.isMissing ? 'dashed' : 'solid'} ${COLORS.detail}`,
          background: colorOf(mark, scale) ?? COLORS.background,
        }}
      >
        <Icon size={14} color={COLORS.text} />
      </span>
      <Text variant="body-small">
        {[item.title, mark?.value].filter(Boolean).join(' ')}
      </Text>
    </Flex>
  );
  // Above the link of the whole tile.
  const style = { position: 'relative', color: 'inherit' } as const;
  return item.href ? (
    <Link
      to={item.href}
      aria-label={label}
      data-item={item.ref}
      style={{ ...style, display: 'block', textDecoration: 'none' }}
    >
      {content}
    </Link>
  ) : (
    <div role="img" aria-label={label} style={style}>
      {content}
    </div>
  );
}

function Tile(props: {
  title: string;
  /** The ref of the room it is for. */
  room?: string;
  href?: string;
  isCurrent?: boolean;
  mark?: PlanMark;
  layer?: PlanLayerData;
  children: ReactNode;
}) {
  const { title, room, href, isCurrent, mark, layer, children } = props;
  const label = [title, ...(mark ? [mark.description] : [])].join(', ');
  return (
    <li
      style={{
        position: 'relative',
        padding: 12,
        borderRadius: 8,
        // Not like a wall.
        border: `1px dashed ${COLORS.detail}`,
        outline: isCurrent ? `3px solid ${COLORS.active}` : undefined,
        background:
          colorOf(mark, layer?.scale) ??
          (isCurrent ? COLORS.activeRoom : COLORS.room),
      }}
    >
      {href && (
        <Link
          to={href}
          aria-label={label}
          aria-current={isCurrent || undefined}
          data-room={room}
          style={{ position: 'absolute', inset: 0, borderRadius: 8 }}
        />
      )}
      <Flex direction="column" gap="2">
        <div
          role={href ? undefined : 'img'}
          aria-label={href ? undefined : label}
          aria-hidden={href ? true : undefined}
        >
          <Text as="p" weight="bold">
            {title}
          </Text>
          {mark?.value && <Text as="p">{mark.value}</Text>}
        </div>
        {children}
      </Flex>
    </li>
  );
}

/**
 * Rooms as tiles, for those that nobody measured, so that can't be on a
 * {@link FloorPlan}. It shows the same of them, but not where they are.
 *
 * @public
 */
export function RoomTiles(
  props: FloorPlanProps & {
    /** Whether to explain the colors, if no plan beside it does. */
    showLegend?: boolean;
  },
) {
  const {
    label,
    rooms,
    highlighted = [],
    hidden = [],
    layer,
    showLegend = true,
  } = props;
  const isShown = ({ ref }: FloorPlanItem) => !hidden.includes(ref);
  const items = (props.items ?? []).filter(isShown);
  const toItems = (contents: FloorPlanItem[], room?: string) =>
    contents.map(item => (
      <Item
        key={item.ref}
        item={item}
        room={room}
        mark={layer?.items?.[item.ref]}
        scale={layer?.scale}
      />
    ));
  return (
    <Flex direction="column" gap="2" role="group" aria-label={label}>
      <Text as="p" variant="body-small" color="secondary">
        Not measured yet, so this doesn't show where{' '}
        {rooms.some(({ isOutdoor }) => isOutdoor) ? 'places' : 'rooms'} are or
        their size.
      </Text>
      <ul
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
          gap: 12,
          listStyle: 'none',
          margin: 0,
          padding: 0,
        }}
      >
        {rooms.map(room => (
          <Tile
            key={room.ref}
            title={room.title}
            room={room.ref}
            href={room.href}
            isCurrent={highlighted.includes(room.ref)}
            mark={layer?.rooms?.[room.ref]}
            layer={layer}
          >
            {toItems((room.items ?? []).filter(isShown), room.title)}
          </Tile>
        ))}
        {items.length > 0 && (
          <Tile title="Not in a room">{toItems(items)}</Tile>
        )}
      </ul>
      {showLegend && layer && <PlanLegend layer={layer} />}
    </Flex>
  );
}
