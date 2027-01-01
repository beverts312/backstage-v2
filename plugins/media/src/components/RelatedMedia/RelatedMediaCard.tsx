import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef, useEntity } from '@backstage/plugin-catalog-react';
import { Alert, Button, Flex, Skeleton, Text } from '@backstage/ui';
import {
  MEDIA_ASSET_KIND,
  isMediaCollection,
} from '@beverts312/backstage-plugin-media-common';
import { useEffect, useRef, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { AssetGrid } from '../AssetGrid';
import { waitUntil } from '../EditAsset/useSave';
import { TitledCard } from '../Fields';
import { listEntities } from '../listEntities';
import { MediaAssetCard } from '../MediaAssetCard';
import { useMediaCookie } from '../useMedia';
import { AddMediaDialog } from './AddMediaDialog';

const PAGE_SIZE = 8;

function Assets({ assets, busy }: { assets: Entity[]; busy: boolean }) {
  const cookie = useMediaCookie();
  return (
    <AssetGrid label="Related media" busy={busy}>
      {assets.map(asset => (
        <li key={stringifyEntityRef(asset)}>
          <MediaAssetCard entity={asset} canLoad={cookie.status === 'ready'} />
        </li>
      ))}
    </AssetGrid>
  );
}

function RelatedMedia({ entity }: { entity: Entity }) {
  const catalogApi = useApi(catalogApiRef);
  const entityRef = stringifyEntityRef(entity);
  const [limit, setLimit] = useState(PAGE_SIZE);
  // Counts how often there were new ones, to load them again.
  const [version, setVersion] = useState(0);
  const [isAdding, setIsAdding] = useState(false);
  const [isWaiting, setIsWaiting] = useState(false);
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  // Asks for them rather than looking at relations, which leave out those that only some
  // people may view.
  const { value, error, loading } = useAsync(
    () =>
      listEntities(catalogApi, {
        limit,
        filter: { kind: MEDIA_ASSET_KIND, 'spec.relatedTo': entityRef },
        order: [
          { field: 'spec.capturedAt', order: 'desc' },
          { field: 'metadata.title', order: 'asc' },
        ],
      }),
    [catalogApi, entityRef, limit, version],
  );

  /** Shows new ones once the catalog has them, also if the dialog is closed by then. */
  async function waitFor(assets: Entity[]) {
    setIsWaiting(true);
    await waitUntil(
      async () => {
        const { items } = await catalogApi.getEntitiesByRefs({
          entityRefs: assets.map(asset => stringifyEntityRef(asset)),
          fields: ['spec.relatedTo'],
        });
        return items.every(item =>
          (item?.spec?.relatedTo as string[] | undefined)?.includes(entityRef),
        );
      },
      () => isGone.current,
    );
    if (!isGone.current) {
      setIsWaiting(false);
      setVersion(count => count + 1);
    }
  }

  const rest = value ? value.totalItems - value.items.length : 0;
  return (
    <TitledCard
      title="Media"
      action={
        <Button
          size="small"
          variant="secondary"
          aria-label="Add media"
          onPress={() => setIsAdding(true)}
        >
          Add
        </Button>
      }
    >
      <Flex direction="column" gap="4">
        {error && (
          <Alert
            status="danger"
            icon
            role="alert"
            title="The media assets can't be loaded right now"
            description={error.message}
          />
        )}
        {!value && loading && (
          <div role="status" aria-label="Loading">
            <Skeleton style={{ width: '100%', height: 120 }} />
          </div>
        )}
        {value?.items.length === 0 && !isWaiting && (
          <Text color="secondary">
            {isMediaCollection(entity)
              ? 'There are no assets in this collection that you can see yet. Choose Add to put some in it.'
              : 'No media yet'}
          </Text>
        )}
        {value && value.items.length > 0 && (
          <Assets assets={value.items} busy={loading} />
        )}
        {isWaiting && (
          <Text role="status" color="secondary">
            Waiting for the catalog to show what you added…
          </Text>
        )}
        {rest > 0 && (
          <div>
            <Button
              size="small"
              variant="secondary"
              isPending={loading}
              onPress={() => setLimit(now => now + 3 * PAGE_SIZE)}
            >
              Show more ({rest})
            </Button>
          </div>
        )}
      </Flex>
      {isAdding && (
        <AddMediaDialog
          entity={entity}
          onLinked={waitFor}
          onClose={() => setIsAdding(false)}
        />
      )}
    </TitledCard>
  );
}

/**
 * Entity page card with the media assets that name an entity in `spec.relatedTo`, and a
 * button to add some. It works on any kind of entity.
 *
 * @public
 */
export function RelatedMediaCard() {
  const { entity } = useEntity();
  // Starts anew on the page of another entity.
  return <RelatedMedia key={stringifyEntityRef(entity)} entity={entity} />;
}
