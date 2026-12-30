import { Button, Flex, Text } from '@backstage/ui';
import { PointerEvent } from 'react';
import { getItemIcon } from '../FloorPlan/itemIcon';
import { EditorItem, EditorView } from './draft';

/** Everything that can be on the plan, by place, to select or drag onto it. */
export function ItemList(props: {
  label: string;
  view: EditorView;
  items: EditorItem[];
  selected?: string;
  onSelect: (key: string) => void;
  onDrag: (event: PointerEvent, item: EditorItem) => void;
}) {
  const { label, view, items, selected, onSelect, onDrag } = props;
  const groups = [
    ...view.rooms.map(room => ({
      key: room.ref,
      title: room.title,
      label: `In ${room.title}`,
      isDrawn: Boolean(room.outline),
      items: items.filter(entry => entry.room === room),
    })),
    {
      key: 'none',
      title: 'Not in a room',
      label: 'Not in a room',
      isDrawn: true,
      items: items.filter(({ room }) => !room),
    },
  ].filter(group => group.items.length > 0);
  return (
    <Flex direction="column" gap="4" role="group" aria-label={label}>
      {groups.length === 0 && (
        <Text as="p" color="secondary">
          Nothing is in these places yet.
        </Text>
      )}
      {groups.map(group => (
        <div key={group.key}>
          <Flex align="baseline" gap="2">
            <Text as="h3" weight="bold">
              {group.title}
            </Text>
            {!group.isDrawn && (
              <Text variant="body-small" color="secondary">
                Not measured yet
              </Text>
            )}
          </Flex>
          <ul
            aria-label={group.label}
            style={{ listStyle: 'none', margin: 0, padding: 0 }}
          >
            {group.items.map(entry => {
              const { key, item } = entry;
              const Icon = getItemIcon(item.ref, item.type);
              return (
                <li key={key}>
                  <Flex align="center" gap="2">
                    {/* Before the button, which keeps its events to itself. */}
                    <div
                      style={{ cursor: group.isDrawn ? 'grab' : undefined }}
                      onPointerDownCapture={event => {
                        // A finger scrolls the list.
                        if (group.isDrawn && event.pointerType !== 'touch') {
                          onDrag(event, entry);
                        }
                      }}
                    >
                      <Button
                        size="small"
                        variant={key === selected ? 'secondary' : 'tertiary'}
                        aria-pressed={key === selected}
                        iconStart={<Icon />}
                        onPress={() => onSelect(key)}
                      >
                        {item.title}
                      </Button>
                    </div>
                    {group.isDrawn && !item.position && (
                      <Text variant="body-small" color="secondary">
                        Not on the plan
                      </Text>
                    )}
                  </Flex>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </Flex>
  );
}
