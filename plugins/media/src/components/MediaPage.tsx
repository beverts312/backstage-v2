import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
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
import {
  Alert,
  Button,
  Checkbox,
  Flex,
  Select,
  Skeleton,
  Text,
} from '@backstage/ui';
import { MEDIA_ASSET_KIND } from '@beverts312/backstage-plugin-media-common';
import { CSSProperties, useEffect, useState } from 'react';
import { FIELD_FILTERS, FieldFilterName, MediaFilters } from '../filters';
import { AssetGrid } from './AssetGrid';
import { MediaAssetCard } from './MediaAssetCard';
import { MediaSearch, MetadataPickers } from './MediaFilters';
import { RelateAssetsDialog } from './RelatedMedia';
import { RunWorkflowDialog } from './RunWorkflowDialog';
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

/** In a corner of the picture, and readable on any. */
const CHECKBOX_STYLE: CSSProperties = {
  position: 'absolute',
  top: 'var(--bui-space-2)',
  left: 'var(--bui-space-2)',
  zIndex: 1,
  display: 'flex',
  padding: 'var(--bui-space-1)',
  borderRadius: 'var(--bui-radius-2)',
  background: 'var(--bui-bg-app)',
};

/** The chosen assets by their entity ref, also those on other pages of the list. */
type Selection = ReadonlyMap<string, Entity>;

/** Adds assets to a selection, or takes them out. */
function withAssets(
  selection: Selection,
  assets: Entity[],
  isSelected: boolean,
): Selection {
  const next = new Map(selection);
  for (const asset of assets) {
    const ref = stringifyEntityRef(asset);
    if (isSelected) {
      next.set(ref, asset);
    } else {
      next.delete(ref);
    }
  }
  return next;
}

function SelectionBar(props: {
  selection: Selection;
  onSelect: (assets: Entity[], isSelected: boolean) => void;
  onClear: () => void;
  onRelate: () => void;
  onRun: () => void;
}) {
  const { selection, onSelect, onClear, onRelate, onRun } = props;
  const { entities } = useEntityList<MediaFilters>();
  const here = entities.filter(entity =>
    selection.has(stringifyEntityRef(entity)),
  ).length;
  if (!entities.length && !selection.size) {
    return null;
  }
  return (
    <Flex
      justify="between"
      align="center"
      gap="4"
      style={{ flexWrap: 'wrap', minHeight: 32 }}
    >
      <Checkbox
        isDisabled={!entities.length}
        isSelected={here > 0 && here === entities.length}
        isIndeterminate={here > 0 && here < entities.length}
        onChange={isSelected => onSelect(entities, isSelected)}
      >
        Select all on this page
      </Checkbox>
      <Flex align="center" gap="2">
        <Text role="status" color="secondary">
          {selection.size > 0 && `${selection.size} selected`}
        </Text>
        {selection.size > 0 && (
          <Button size="small" variant="tertiary" onPress={onClear}>
            Clear selection
          </Button>
        )}
        <Button
          size="small"
          variant="secondary"
          isDisabled={!selection.size}
          onPress={onRelate}
        >
          Relate to
        </Button>
        <Button
          size="small"
          variant="secondary"
          isDisabled={!selection.size}
          onPress={onRun}
        >
          Run workflow
        </Button>
      </Flex>
    </Flex>
  );
}

/** The list, and what can be done with several assets at once. */
function Assets() {
  const [selection, setSelection] = useState<Selection>(new Map());
  /** Those in each dialog, which stay when the selection changes. */
  const [toRun, setToRun] = useState<Entity[]>();
  const [toRelate, setToRelate] = useState<Entity[]>();
  const select = (assets: Entity[], isSelected: boolean) =>
    setSelection(now => withAssets(now, assets, isSelected));
  return (
    <Flex direction="column" gap="4">
      <SelectionBar
        selection={selection}
        onSelect={select}
        onClear={() => setSelection(new Map())}
        onRelate={() => setToRelate([...selection.values()])}
        onRun={() => setToRun([...selection.values()])}
      />
      <AssetList selection={selection} onSelect={select} />
      {toRelate && (
        <RelateAssetsDialog
          assets={toRelate}
          onLinked={linked => select(linked, false)}
          onClose={() => setToRelate(undefined)}
        />
      )}
      {toRun && (
        <RunWorkflowDialog
          assets={toRun}
          onStarted={started => select(started, false)}
          onClose={() => setToRun(undefined)}
        />
      )}
    </Flex>
  );
}

function AssetList(props: {
  selection: Selection;
  onSelect: (assets: Entity[], isSelected: boolean) => void;
}) {
  const { selection, onSelect } = props;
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
      <AssetGrid label="Media assets" busy>
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index}>
            <Skeleton style={{ width: '100%', height: 190 }} />
          </li>
        ))}
      </AssetGrid>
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
        <AssetGrid label="Media assets" busy={loading}>
          {entities.map(entity => (
            <li
              key={stringifyEntityRef(entity)}
              style={{ position: 'relative' }}
            >
              <MediaAssetCard
                entity={entity}
                canLoad={cookie.status === 'ready'}
              />
              {/* Beside the card and not in it, as all of that is a link. */}
              <div style={CHECKBOX_STYLE}>
                <Checkbox
                  aria-label={`Select ${
                    entity.metadata.title ?? entity.metadata.name
                  }`}
                  isSelected={selection.has(stringifyEntityRef(entity))}
                  onChange={isSelected => onSelect([entity], isSelected)}
                />
              </div>
            </li>
          ))}
        </AssetGrid>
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
