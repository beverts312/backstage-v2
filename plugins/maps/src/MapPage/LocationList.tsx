import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import { Button, Flex, Link, Text } from '@backstage/ui';
import { Location } from '@beverts312/backstage-plugin-maps-common';
import { Precision } from './markers';

export const PRECISIONS: Record<Precision, string> = {
  address: 'Address',
  city: 'City',
  region: 'State or region',
  country: 'Country',
};

/** Buildings and contacts, with how exactly each was found. */
export function LocationList(props: {
  label: string;
  locations: Location[];
  /** Without it, there are no buttons for the map. */
  onShow?: (location: Location) => void;
}) {
  const { label, locations, onShow } = props;
  const hrefOf = useEntityRefLink();
  return (
    <ul
      aria-label={label}
      style={{ listStyle: 'none', margin: 0, padding: 0, minWidth: 0 }}
    >
      {locations.map(location => {
        const { address, entityRef, position, title, type } = location;
        return (
          <li
            key={entityRef}
            style={{
              padding: 'var(--bui-space-3) 0',
              borderBottom: '1px solid var(--bui-border-1)',
              overflowWrap: 'anywhere',
            }}
          >
            <Flex justify="between" align="center" gap="3">
              <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
                <Link href={hrefOf(entityRef)}>{title}</Link>
                <Text variant="body-small">{address}</Text>
                <Text variant="body-small" color="secondary">
                  {type === 'contact' ? 'Contact' : 'Building'}
                  {' · '}
                  {position
                    ? `Found: ${PRECISIONS[position.precision].toLowerCase()}`
                    : 'Not found'}
                </Text>
              </Flex>
              {position && onShow && (
                <Button
                  variant="secondary"
                  size="small"
                  aria-label={`Show ${title} on the map`}
                  onPress={() => onShow(location)}
                  style={{ flex: 'none' }}
                >
                  Show
                </Button>
              )}
            </Flex>
          </li>
        );
      })}
    </ul>
  );
}
