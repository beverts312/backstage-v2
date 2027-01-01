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

/** What the list says about a location, and what it can be filtered by. */
export function getResult(location: Location): Precision | 'none' | 'failed' {
  return (
    location.position?.precision ?? (location.lookupFailed ? 'failed' : 'none')
  );
}

const RESULTS: Record<ReturnType<typeof getResult>, string> = {
  address: 'Found: address',
  city: 'Found: city',
  region: 'Found: state or region',
  country: 'Found: country',
  none: 'Not found',
  failed: "Couldn't look up",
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
      {location => (
        <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
          <Link href={hrefOf(location.entityRef)}>{location.title}</Link>
          <Text variant="body-small">{location.address}</Text>
          <Text variant="body-small" color="secondary">
            {location.type === 'person' ? 'Person' : 'Building'}
            {' · '}
            {RESULTS[getResult(location)]}
          </Text>
        </Flex>
      )}
    </PagedList>
  );
}
