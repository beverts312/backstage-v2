import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Alert, Button, Flex, Skeleton } from '@backstage/ui';
import { LocatedMedia } from '@beverts312/backstage-plugin-maps-common';
import {
  AssetGrid,
  MediaAssetCard,
  useMediaCookie,
} from '@beverts312/backstage-plugin-media-react';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { MediaList } from './MediaList';
import { Selection } from './Selection';

const PAGE_SIZE = 8;

/** What the cards and the check of the spec need. Metadata can be long. */
const FIELDS = [
  'apiVersion',
  'kind',
  'metadata.name',
  'metadata.namespace',
  'metadata.title',
  'spec.type',
  'spec.owner',
  'spec.duration',
  'spec.files',
];

/** Cards with thumbnails. Only some at first, as there can be thousands at one spot. */
function MediaCards(props: { label: string; assets: LocatedMedia[] }) {
  const { label, assets } = props;
  const catalogApi = useApi(catalogApiRef);
  const cookie = useMediaCookie();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const { value, error, loading } = useAsync(async () => {
    const { items } = await catalogApi.getEntitiesByRefs({
      entityRefs: assets.slice(0, limit).map(({ entityRef }) => entityRef),
      fields: FIELDS,
    });
    return items.filter((item): item is Entity => item !== undefined);
  }, [catalogApi, assets, limit]);

  if (error) {
    return (
      <Flex direction="column" gap="3">
        <Alert
          status="warning"
          icon
          role="alert"
          title="Could not load the pictures"
          description={error.message}
        />
        <MediaList label={label} assets={assets} />
      </Flex>
    );
  }
  if (!value) {
    return (
      <Skeleton
        width="100%"
        height={160}
        role="status"
        aria-label="Loading the assets"
      />
    );
  }
  return (
    <Flex direction="column" gap="3">
      <AssetGrid label={label} busy={loading} columnWidth={140}>
        {value.map(asset => (
          <li key={stringifyEntityRef(asset)}>
            <MediaAssetCard
              entity={asset}
              canLoad={cookie.status === 'ready'}
            />
          </li>
        ))}
      </AssetGrid>
      {assets.length > limit && (
        <Button
          variant="secondary"
          isDisabled={loading}
          onPress={() => setLimit(now => now + PAGE_SIZE)}
          style={{ alignSelf: 'start' }}
        >
          Show more
        </Button>
      )}
    </Flex>
  );
}

/**
 * The assets in the marker that was chosen. The app loads their thumbnails, and not the frame, so
 * Google's script never gets them.
 */
export function MediaSelection(props: {
  assets: LocatedMedia[];
  onClose: () => void;
}) {
  const { assets, onClose } = props;
  const id = assets.map(({ entityRef }) => entityRef).join();
  const title =
    assets.length === 1 ? 'Chosen asset' : `${assets.length} chosen assets`;
  return (
    <Selection id={id} title={title} onClose={onClose}>
      <MediaCards key={id} label={title} assets={assets} />
    </Selection>
  );
}
