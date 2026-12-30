import { Flex, Link, Text } from '@backstage/ui';
import { getItemIcon } from './itemIcon';
import { PlanMark } from '@beverts312/backstage-plugin-places-react';
import { FloorPlanItem, FloorPlanProps } from './types';

function Name(props: { title: string; href?: string; weight?: 'bold' }) {
  return props.href ? (
    <Link href={props.href} weight={props.weight}>
      {props.title}
    </Link>
  ) : (
    <Text weight={props.weight}>{props.title}</Text>
  );
}

/** What the layer that is on says of a room or item. */
export function Description(props: { mark?: PlanMark }) {
  return props.mark ? (
    <Text variant="body-small">{props.mark.description}</Text>
  ) : null;
}

/** Things in a room or on a floor, with links to them. */
export function Items(props: {
  label: string;
  items: FloorPlanItem[];
  /** Whether the room or floor they are in is drawn. */
  isDrawn: boolean;
  marks?: Record<string, PlanMark>;
}) {
  return (
    <ul
      aria-label={props.label}
      style={{ listStyle: 'none', margin: 0, padding: 0 }}
    >
      {props.items.map(item => {
        const Icon = getItemIcon(item.ref, item.type);
        return (
          <li key={item.ref}>
            <Flex align="center" gap="2" py="1">
              <Icon size={16} aria-hidden style={{ flexShrink: 0 }} />
              <Name title={item.title} href={item.href} />
              <Description mark={props.marks?.[item.ref]} />
              {item.isMissing && (
                <Text variant="body-small" color="secondary">
                  Not in the catalog
                </Text>
              )}
              {props.isDrawn && !item.position && (
                <Text variant="body-small" color="secondary">
                  Not on the plan
                </Text>
              )}
            </Flex>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Everything on a {@link FloorPlan} as a list, by room, and also what isn't on
 * it because it has no outline or position.
 *
 * @public
 */
export function FloorPlanList(props: FloorPlanProps) {
  const { label, rooms, layer, hidden = [] } = props;
  const isShown = ({ ref }: FloorPlanItem) => !hidden.includes(ref);
  const items = (props.items ?? []).filter(isShown);
  return (
    <Flex direction="column" gap="4" role="group" aria-label={label}>
      {rooms.map(room => {
        const inRoom = (room.items ?? []).filter(isShown);
        return (
          <div key={room.ref} data-room={room.ref}>
            <Flex align="baseline" gap="2">
              <Text as="h3">
                <Name title={room.title} href={room.href} weight="bold" />
              </Text>
              <Description mark={layer?.rooms?.[room.ref]} />
              {!room.outline && (
                <Text variant="body-small" color="secondary">
                  Not on the plan
                </Text>
              )}
            </Flex>
            {inRoom.length > 0 && (
              <Items
                label={`In ${room.title}`}
                items={inRoom}
                isDrawn={Boolean(room.outline)}
                marks={layer?.items}
              />
            )}
          </div>
        );
      })}
      {items.length > 0 && (
        <div>
          <Text as="h3" weight="bold">
            Not in a room
          </Text>
          <Items
            label="Not in a room"
            items={items}
            isDrawn
            marks={layer?.items}
          />
        </div>
      )}
    </Flex>
  );
}
