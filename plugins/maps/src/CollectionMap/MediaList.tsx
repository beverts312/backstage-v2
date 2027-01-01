import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import { Button, Flex, Link } from '@backstage/ui';
import { LocatedMedia } from '@beverts312/backstage-plugin-maps-common';
import { useState } from 'react';

const PAGE_SIZE = 50;

/** Media assets, which link to their pages. Only some at first, as there can be thousands. */
export function MediaList(props: {
  label: string;
  assets: LocatedMedia[];
  /** Without it, there are no buttons for the map. */
  onShow?: (asset: LocatedMedia) => void;
}) {
  const { label, assets, onShow } = props;
  const hrefOf = useEntityRefLink();
  const [limit, setLimit] = useState(PAGE_SIZE);
  return (
    <Flex direction="column" gap="3">
      <ul
        aria-label={label}
        style={{ listStyle: 'none', margin: 0, padding: 0, minWidth: 0 }}
      >
        {assets.slice(0, limit).map(asset => (
          <li
            key={asset.entityRef}
            style={{
              padding: 'var(--bui-space-3) 0',
              borderBottom: '1px solid var(--bui-border-1)',
              overflowWrap: 'anywhere',
            }}
          >
            <Flex justify="between" align="center" gap="3">
              <Link href={hrefOf(asset.entityRef)}>{asset.title}</Link>
              {onShow && (
                <Button
                  variant="secondary"
                  size="small"
                  aria-label={`Show ${asset.title} on the map`}
                  onPress={() => onShow(asset)}
                  style={{ flex: 'none' }}
                >
                  Show
                </Button>
              )}
            </Flex>
          </li>
        ))}
      </ul>
      {assets.length > limit && (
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
