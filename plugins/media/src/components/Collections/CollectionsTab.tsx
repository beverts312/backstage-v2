import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { Content } from '@backstage/core-components';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Button,
  Card,
  CardBody,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  MEDIA_ASSET_KIND,
  MEDIA_COLLECTION_KIND,
  getMediaCollectionSpec,
  isRestricted,
  mediaCollectionCreatePermission,
} from '@beverts312/backstage-plugin-media-common';
import { AssetGrid } from '@beverts312/backstage-plugin-media-react';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { listEntities } from '../listEntities';
import { countAssets } from '../RelatedMedia/LinkDialog';
import { NewCollectionDialog } from './NewCollectionDialog';

const PAGE_SIZE = 24;

function CollectionCard(props: {
  entity: Entity;
  /** Undefined if it isn't known. */
  count?: number;
}) {
  const { entity, count } = props;
  const link = useEntityRefLink();
  const { name, title = name, description } = entity.metadata;
  const spec = getMediaCollectionSpec(entity);
  const facts = [
    count !== undefined && countAssets(count),
    spec?.success && isRestricted(spec.data) && 'Restricted',
  ].filter(Boolean);
  return (
    <Card href={link(entity)} label={title} style={{ height: '100%' }}>
      <CardBody>
        <Flex direction="column" gap="1">
          <Text weight="bold" style={{ overflowWrap: 'anywhere' }}>
            {title}
          </Text>
          {facts.length > 0 && (
            <Text variant="body-small" color="secondary">
              {facts.join(' · ')}
            </Text>
          )}
          {description && (
            <Text
              variant="body-small"
              style={{
                display: '-webkit-box',
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: 3,
                overflow: 'hidden',
                overflowWrap: 'anywhere',
              }}
            >
              {description}
            </Text>
          )}
        </Flex>
      </CardBody>
    </Card>
  );
}

/** How many assets that the user may see are related to each entity. */
function useCounts() {
  const catalogApi = useApi(catalogApiRef);
  return useAsync(async () => {
    const { facets } = await catalogApi.getEntityFacets({
      filter: { kind: MEDIA_ASSET_KIND },
      facets: ['spec.relatedTo'],
    });
    return new Map(
      facets['spec.relatedTo'].map(({ value, count }) => [value, count]),
    );
  }, [catalogApi]).value;
}

/** The collections that the user may see, and a button to create one for those who may. */
export function CollectionsTab() {
  const catalogApi = useApi(catalogApiRef);
  const { allowed } = usePermission({
    permission: mediaCollectionCreatePermission,
  });
  const [limit, setLimit] = useState(PAGE_SIZE);
  // Counts how often to load them again.
  const [version, setVersion] = useState(0);
  const [isCreating, setIsCreating] = useState(false);
  const { value, error, loading } = useAsync(
    () =>
      listEntities(catalogApi, {
        limit,
        filter: { kind: MEDIA_COLLECTION_KIND },
        order: [
          { field: 'metadata.title', order: 'asc' },
          { field: 'metadata.name', order: 'asc' },
        ],
      }),
    [catalogApi, limit, version],
  );
  const counts = useCounts();
  const reload = () => setVersion(now => now + 1);
  const rest = value ? value.totalItems - value.items.length : 0;

  return (
    <Content>
      <Flex direction="column" gap="4">
        <Flex
          justify="between"
          align="center"
          gap="4"
          style={{ flexWrap: 'wrap' }}
        >
          <Text as="p" color="secondary">
            Assets that belong together, such as an album or a project.
          </Text>
          {allowed && (
            <Button onPress={() => setIsCreating(true)}>New collection</Button>
          )}
        </Flex>
        {error && (
          <div role="alert">
            <Alert
              status="danger"
              title="The collections can't be loaded right now"
              customActions={
                <Button size="small" variant="secondary" onPress={reload}>
                  Try again
                </Button>
              }
            />
          </div>
        )}
        {!value && loading && (
          <div role="status" aria-label="Loading">
            <Skeleton style={{ width: '100%', height: 120 }} />
          </div>
        )}
        {value?.items.length === 0 && (
          <Text role="status" color="secondary">
            There are no collections that you can see yet.
          </Text>
        )}
        {value && value.items.length > 0 && (
          <AssetGrid label="Collections" busy={loading}>
            {value.items.map(entity => {
              const ref = stringifyEntityRef(entity);
              return (
                <li key={ref}>
                  <CollectionCard
                    entity={entity}
                    count={counts && (counts.get(ref) ?? 0)}
                  />
                </li>
              );
            })}
          </AssetGrid>
        )}
        {rest > 0 && (
          <div>
            <Button
              size="small"
              variant="secondary"
              isPending={loading}
              onPress={() => setLimit(now => now + PAGE_SIZE)}
            >
              Show more ({rest})
            </Button>
          </div>
        )}
      </Flex>
      {isCreating && (
        <NewCollectionDialog
          onClose={() => {
            setIsCreating(false);
            reload();
          }}
        />
      )}
    </Content>
  );
}
