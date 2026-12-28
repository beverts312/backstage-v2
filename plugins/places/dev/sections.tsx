import { Text } from '@backstage/ui';
import { RoomSectionBlueprint } from '@beverts312/backstage-plugin-places-react';

/** Only for rooms with a desk. */
export const deskSection = RoomSectionBlueprint.make({
  name: 'desk',
  params: {
    loader:
      async () =>
      ({ room }) =>
        room.items?.some(({ title }) => title === 'Desk') ? (
          <div>
            <Text as="h4" weight="bold">
              Example section
            </Text>
            <Text as="p">A desk is here</Text>
          </div>
        ) : null,
  },
});
