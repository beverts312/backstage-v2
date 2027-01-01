import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import { Flex, Link, Text } from '@backstage/ui';
import { Location } from '@beverts312/backstage-plugin-maps-common';
import { Precision } from './markers';
import { PagedList } from './PagedList';

export const PRECISIONS: Record<Precision, string> = {
  address: 'Address',
  city: 'City',
  region: 'State or region',
  country: 'Country',
};

/** Buildings and people, with how exactly each was found. */
export function LocationList(props: {
  label: string;
  locations: Location[];
  /** Without it, there are no buttons for the map. */
  onShow?: (location: Location) => void;
}) {
  const { label, locations, onShow } = props;
  const hrefOf = useEntityRefLink();
  return (
    <PagedList
      label={label}
      items={locations}
      canShow={({ position }) => position !== undefined}
      onShow={onShow}
    >
      {({ address, entityRef, position, title, type }) => (
        <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
          <Link href={hrefOf(entityRef)}>{title}</Link>
          <Text variant="body-small">{address}</Text>
          <Text variant="body-small" color="secondary">
            {type === 'person' ? 'Person' : 'Building'}
            {' · '}
            {position
              ? `Found: ${PRECISIONS[position.precision].toLowerCase()}`
              : 'Not found'}
          </Text>
        </Flex>
      )}
    </PagedList>
  );
}
