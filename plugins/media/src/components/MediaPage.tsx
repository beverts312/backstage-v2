import { stringifyEntityRef } from '@backstage/catalog-model';
import { Content } from '@backstage/core-components';
import {
  CatalogFilterLayout,
  EntityKindFilter,
  EntityListProvider,
  EntityOrderFilter,
  EntityOwnerPicker,
  EntityTagPicker,
  EntityTypePicker,
  UserListPicker,
  useEntityList,
} from '@backstage/plugin-catalog-react';
import { Alert, Button, Flex, Select, Skeleton, Text } from '@backstage/ui';
import { MEDIA_ASSET_KIND } from '@beverts312/backstage-plugin-media-common';
import { ReactNode, useEffect, useState } from 'react';
import { FIELD_FILTERS, FieldFilterName, MediaFilters } from '../filters';
import { MediaAssetCard } from './MediaAssetCard';
import { MediaSearch, MetadataPickers } from './MediaFilters';
import { useMediaCookie } from './useMedia';

const PAGE_SIZE = 24;

/** The orders to choose from. Assets without the field come last. */
const ORDERS: Array<{ label: string; order: [string, 'asc' | 'desc'] }> = [
  { label: 'Title, A to Z', order: ['metadata.title', 'asc'] },
  { label: 'Title, Z to A', order: ['metadata.title', 'desc'] },
  { label: 'Newest first', order: ['spec.capturedAt', 'desc'] },
  { label: 'Oldest first', order: ['spec.capturedAt', 'asc'] },
];

/**
 * Always lists media assets. The catalog's own kind picker would take another kind
 * from the URL.
 */
function OnlyMediaAssets() {
  const { updateFilters } = useEntityList();
  useEffect(() => {
    updateFilters({
      kind: new EntityKindFilter(MEDIA_ASSET_KIND.toLowerCase(), 'Media asset'),
    });
  }, [updateFilters]);
  return null;
}

function OrderPicker() {
  const { queryParameters, updateFilters } = useEntityList();
  const [selected, setSelected] = useState(() => {
    const inUrl = String(queryParameters.order);
    return Math.max(
      0,
      ORDERS.findIndex(({ order }) => String(order) === inUrl),
    );
  });
  useEffect(() => {
    updateFilters({ order: new EntityOrderFilter([ORDERS[selected].order]) });
  }, [selected, updateFilters]);
  return (
    <Select
      label="Sort by"
      selectedKey={String(selected)}
      onSelectionChange={key => setSelected(Number(key))}
      options={ORDERS.map(({ label }, index) => ({
        id: String(index),
        label,
      }))}
    />
  );
}

/** As many columns as fit, and one on a phone. */
function Grid(props: { busy?: boolean; children: ReactNode }) {
  return (
    <ul
      aria-label="Media assets"
      aria-busy={props.busy}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))',
        gap: 'var(--bui-space-4)',
        listStyle: 'none',
        margin: 0,
        padding: 0,
        opacity: props.busy ? 0.6 : undefined,
      }}
    >
      {props.children}
    </ul>
  );
}

function Assets() {
  const {
    entities,
    error,
    filters,
    loading,
    pageInfo,
    refresh,
    totalItems,
    totalItemsLoading,
  } = useEntityList<MediaFilters>();
  const cookie = useMediaCookie();

  if (error) {
    return (
      <div role="alert">
        <Alert
          status="danger"
          title="The media assets can't be loaded right now"
          customActions={
            <Button size="small" variant="secondary" onPress={refresh}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }
  if (loading && !entities.length) {
    return (
      <Grid busy>
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index}>
            <Skeleton style={{ width: '100%', height: 190 }} />
          </li>
        ))}
      </Grid>
    );
  }
  const filtered = Boolean(
    filters.type ||
      filters.owners ||
      filters.tags ||
      filters.text ||
      (Object.keys(FIELD_FILTERS) as FieldFilterName[]).some(
        name => filters[name],
      ) ||
      (filters.user && filters.user.value !== 'all'),
  );
  // The search and the owned filter set themselves a while after the page is there, and
  // each time the list goes back to its first page.
  const filtersReady = Boolean(filters.user) && 'text' in filters;
  let none = 'There are no media assets that you can see yet.';
  if (filtered) {
    none = 'No media assets match these filters.';
  }
  return (
    <Flex direction="column" gap="4">
      <div role="status">
        {entities.length === 0 && !loading && (
          <Text color="secondary">{none}</Text>
        )}
        {entities.length > 0 &&
          totalItems !== undefined &&
          !totalItemsLoading && (
            <Text color="secondary">
              {totalItems === 1 ? '1 asset' : `${totalItems} assets`}
            </Text>
          )}
      </div>
      {entities.length > 0 && (
        <Grid busy={loading}>
          {entities.map(entity => (
            <li key={stringifyEntityRef(entity)}>
              <MediaAssetCard
                entity={entity}
                canLoad={cookie.status === 'ready'}
              />
            </li>
          ))}
        </Grid>
      )}
      {(pageInfo?.prev || pageInfo?.next) && (
        <nav aria-label="Pages of media assets">
          <Flex justify="center" gap="2">
            <Button
              variant="secondary"
              isDisabled={!pageInfo.prev || loading || !filtersReady}
              onPress={pageInfo.prev}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              isDisabled={!pageInfo.next || loading || !filtersReady}
              onPress={pageInfo.next}
            >
              Next
            </Button>
          </Flex>
        </nav>
      )}
    </Flex>
  );
}

/** Every media asset that the user may see, with the catalog's own filters. */
export function MediaPage() {
  return (
    <Content>
      <EntityListProvider pagination={{ mode: 'cursor', limit: PAGE_SIZE }}>
        <OnlyMediaAssets />
        <CatalogFilterLayout>
          <CatalogFilterLayout.Filters>
            <Flex direction="column" gap="4" mb="2">
              <MediaSearch />
              <OrderPicker />
            </Flex>
            <UserListPicker initialFilter="all" />
            <EntityTypePicker />
            <EntityOwnerPicker />
            <EntityTagPicker />
            <MetadataPickers />
          </CatalogFilterLayout.Filters>
          <CatalogFilterLayout.Content>
            <Assets />
          </CatalogFilterLayout.Content>
        </CatalogFilterLayout>
      </EntityListProvider>
    </Content>
  );
}
