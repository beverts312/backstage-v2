import { Button, Flex } from '@backstage/ui';
import { ReactNode, useState } from 'react';

const PAGE_SIZE = 50;

/** Shows only some at first, as there can be thousands. */
export function PagedList<
  T extends { entityRef: string; title: string },
>(props: {
  label: string;
  items: T[];
  children: (item: T) => ReactNode;
  /** Whether an item has a button for the map. */
  canShow: (item: T) => boolean;
  onShow?: (item: T) => void;
}) {
  const { label, items, children, canShow, onShow } = props;
  const [limit, setLimit] = useState(PAGE_SIZE);
  return (
    <Flex direction="column" gap="3">
      <ul
        aria-label={label}
        style={{ listStyle: 'none', margin: 0, padding: 0, minWidth: 0 }}
      >
        {items.slice(0, limit).map(item => (
          <li
            key={item.entityRef}
            style={{
              padding: 'var(--bui-space-3) 0',
              borderBottom: '1px solid var(--bui-border-1)',
              overflowWrap: 'anywhere',
            }}
          >
            <Flex justify="between" align="center" gap="3">
              {children(item)}
              {onShow && canShow(item) && (
                <Button
                  variant="secondary"
                  size="small"
                  aria-label={`Show ${item.title} on the map`}
                  onPress={() => onShow(item)}
                  style={{ flex: 'none' }}
                >
                  Show
                </Button>
              )}
            </Flex>
          </li>
        ))}
      </ul>
      {items.length > limit && (
        <Button
          variant="secondary"
          onPress={() => setLimit(now => now + PAGE_SIZE)}
          style={{ alignSelf: 'start' }}
        >
          Show more
        </Button>
      )}
    </Flex>
  );
}
