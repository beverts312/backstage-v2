import { Flex, Link, Text } from '@backstage/ui';
import { getItemIcon } from './itemIcon';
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

function Items(props: {
  label: string;
  items: FloorPlanItem[];
  /** Whether the room or floor they are in is drawn. */
  isDrawn: boolean;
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
  const { label, rooms, items = [] } = props;
  return (
    <Flex direction="column" gap="4" role="group" aria-label={label}>
      {rooms.map(room => (
        <div key={room.ref}>
          <Flex align="baseline" gap="2">
            <Text as="h3">
              <Name title={room.title} href={room.href} weight="bold" />
            </Text>
            {!room.outline && (
              <Text variant="body-small" color="secondary">
                Not on the plan
              </Text>
            )}
          </Flex>
          {room.items && room.items.length > 0 && (
            <Items
              label={`In ${room.title}`}
              items={room.items}
              isDrawn={Boolean(room.outline)}
            />
          )}
        </div>
      ))}
      {items.length > 0 && (
        <div>
          <Text as="h3" weight="bold">
            Not in a room
          </Text>
          <Items label="Not in a room" items={items} isDrawn />
        </div>
      )}
    </Flex>
  );
}
