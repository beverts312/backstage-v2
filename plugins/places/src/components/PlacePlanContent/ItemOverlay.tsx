import { ButtonIcon, Flex, Link, Popover, Text } from '@backstage/ui';
import { ItemControls } from '@beverts312/backstage-plugin-places-react';
import { RiCloseLine } from '@remixicon/react';
import { useEffect, useMemo, useRef } from 'react';
import { FloorPlanItem } from '../FloorPlan';
import { getItemType } from './itemFilter';

function Contents(props: {
  item: FloorPlanItem;
  rooms: string[];
  controls: ItemControls[];
  onClose: () => void;
}) {
  const { item, rooms, controls, onClose } = props;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    // It may not be in its place yet, and scrolling would close it.
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      ref={ref}
      // The popover has no role of its own, as the plan can be used meanwhile.
      role="dialog"
      aria-label={item.title}
      tabIndex={-1}
      style={{ outline: 'none', width: 320, maxWidth: '100%' }}
    >
      <Flex direction="column" gap="4">
        <div>
          <Flex align="center" justify="between" gap="2">
            <Text as="h3" variant="title-x-small">
              {item.title}
            </Text>
            <ButtonIcon
              size="small"
              variant="tertiary"
              aria-label={`Close ${item.title}`}
              icon={<RiCloseLine />}
              onPress={onClose}
            />
          </Flex>
          <Text as="p" variant="body-small" color="secondary">
            {[
              getItemType(item),
              ...(rooms.length ? [rooms.join(', ')] : []),
            ].join(' in ')}
          </Text>
        </div>
        {controls.map(({ id, Controls }) => (
          <Controls key={id} item={item} />
        ))}
        {item.href && <Link href={item.href}>Open page</Link>}
      </Flex>
    </section>
  );
}

/**
 * What was clicked on the plan, with the controls that other plugins have for it.
 * Render it outside of what listens for clicks on the plan, as React also passes
 * on those in here.
 */
export function ItemOverlay(props: {
  item: FloorPlanItem;
  /** The titles of the rooms it is in. */
  rooms: string[];
  /** All there are. It shows those for the item. */
  controls: ItemControls[];
  /** What it points to. */
  anchor: Element;
  /** It was closed from inside, or the page was scrolled. */
  onClose: () => void;
}) {
  const { item, rooms, controls, anchor, onClose } = props;
  const triggerRef = useMemo(() => ({ current: anchor }), [anchor]);
  return (
    <Popover
      isOpen
      // Otherwise something invisible is above the plan, and gets the second click
      // of a double click.
      isNonModal
      // It would also close when a dialog that it opened gets focus.
      shouldCloseOnInteractOutside={() => false}
      onOpenChange={isOpen => !isOpen && onClose()}
      triggerRef={triggerRef}
    >
      <Contents
        key={item.ref}
        item={item}
        rooms={rooms}
        controls={controls.filter(({ filter }) => filter(item))}
        onClose={onClose}
      />
    </Popover>
  );
}
