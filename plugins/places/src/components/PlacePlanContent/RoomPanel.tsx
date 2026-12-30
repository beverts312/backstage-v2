import { ButtonIcon, Flex, Link, Text } from '@backstage/ui';
import {
  PlanLayerData,
  RoomSection,
} from '@beverts312/backstage-plugin-places-react';
import { RiCloseLine } from '@remixicon/react';
import { forwardRef } from 'react';
import { FloorPlanRoom } from '../FloorPlan';
import { Description, Items } from '../FloorPlan/FloorPlanList';
import { groupByType } from './groupByType';

/** Everything in one room, in place of the list of a whole floor. */
export const RoomPanel = forwardRef<
  HTMLElement,
  {
    /** With a link to its page. */
    room: FloorPlanRoom;
    /** Refs of the items to leave out. */
    hidden: string[];
    layer?: PlanLayerData;
    sections: RoomSection[];
    onClose: () => void;
  }
>(({ room, hidden, layer, sections, onClose }, ref) => {
  const { items = [], outline, isOutdoor } = room;
  const shown = items.filter(({ ref: item }) => !hidden.includes(item));
  return (
    // Escape is a shortcut for its close button.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={ref}
      aria-label={room.title}
      // Gets focus when it opens.
      tabIndex={-1}
      style={{ outline: 'none' }}
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          // It closes only this, and doesn't also leave full screen.
          event.preventDefault();
          onClose();
        }
      }}
    >
      <Flex direction="column" gap="4">
        <div>
          <Flex align="center" justify="between" gap="2">
            <Text as="h3" variant="title-x-small">
              {room.title}
            </Text>
            <ButtonIcon
              size="small"
              variant="tertiary"
              aria-label={`Close ${room.title}`}
              icon={<RiCloseLine />}
              onPress={onClose}
            />
          </Flex>
          <Flex align="baseline" gap="2">
            <Description mark={layer?.rooms?.[room.ref]} />
            {!outline && (
              <Text variant="body-small" color="secondary">
                Not on the plan
              </Text>
            )}
          </Flex>
          {room.href && (
            <Link href={room.href}>
              {isOutdoor ? 'Open place' : 'Open room'}
            </Link>
          )}
        </div>
        {sections.map(({ id, Section }) => (
          <Section key={id} room={room} />
        ))}
        {groupByType(shown).map(group => (
          <div key={group.title}>
            <Text as="h4" weight="bold">
              {group.title}
            </Text>
            <Items
              label={group.title}
              items={group.items}
              isDrawn={Boolean(outline)}
              marks={layer?.items}
            />
          </div>
        ))}
        {items.length > shown.length && (
          <Text as="p" color="secondary">
            {items.length - shown.length} hidden by the filter
          </Text>
        )}
        {items.length === 0 && (
          <Text as="p" color="secondary">
            {isOutdoor
              ? 'Nothing is in this place yet.'
              : 'Nothing is in this room yet.'}
          </Text>
        )}
      </Flex>
    </section>
  );
});
