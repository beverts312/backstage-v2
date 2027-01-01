import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  entityPresentationSnapshot,
} from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  Alert,
  Checkbox,
  Flex,
  SearchField,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  MEDIA_ASSET_KIND,
  mediaAssetUpdatePermission,
} from '@beverts312/backstage-plugin-media-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import useDebounce from 'react-use/esm/useDebounce';
import { TEXT_FIELDS } from '../../filters';
import { AssetPicture } from '../MediaAssetCard';
import { useMediaCookie } from '../useMedia';
import { LinkDialog, countAssets, titleOf } from './LinkDialog';
import { useLinkAssets } from './useLinkAssets';

const LIMIT = 20;

/** Finds the first assets with a text, and whether the user may edit each. */
function useAssetSearch(entityRef: string, text: string) {
  const catalogApi = useApi(catalogApiRef);
  const permissionApi = useApi(permissionApiRef);
  const [term, setTerm] = useState('');
  useDebounce(() => setTerm(text.trim()), 250, [text]);
  return useAsync(async () => {
    const { items, totalItems } = await catalogApi.queryEntities({
      limit: LIMIT,
      filter: { kind: MEDIA_ASSET_KIND },
      query: { $not: { 'spec.relatedTo': { $contains: entityRef } } },
      // Not by title, as that would leave out those without one.
      orderFields: { field: 'metadata.name', order: 'asc' },
      ...(term && { fullTextFilter: { term, fields: TEXT_FIELDS } }),
    });
    const assets = await Promise.all(
      items.map(async asset => {
        const { result } = await permissionApi.authorize({
          permission: mediaAssetUpdatePermission,
          resourceRef: stringifyEntityRef(asset),
        });
        return { asset, canEdit: result === AuthorizeResult.ALLOW };
      }),
    );
    return { assets, hasMore: totalItems > items.length };
  }, [catalogApi, permissionApi, entityRef, term]);
}

/** Chooses assets that show an entity, or are about it. */
export function AddMediaDialog(props: {
  /** What to relate them to. */
  entity: Entity;
  /** Gets those that are saved. */
  onLinked: (assets: Entity[]) => void;
  onClose: () => void;
}) {
  const { entity, onLinked, onClose } = props;
  const entityRef = stringifyEntityRef(entity);
  const [text, setText] = useState('');
  /** By entity ref, also those that another search found. */
  const [selected, setSelected] = useState<ReadonlyMap<string, Entity>>(
    new Map(),
  );
  const { value, error, loading } = useAssetSearch(entityRef, text);
  const { state, link, stop } = useLinkAssets(onLinked);
  const cookie = useMediaCookie();

  const select = (asset: Entity, isSelected: boolean) =>
    setSelected(now => {
      const next = new Map(now);
      if (isSelected) {
        next.set(stringifyEntityRef(asset), asset);
      } else {
        next.delete(stringifyEntityRef(asset));
      }
      return next;
    });

  return (
    <LinkDialog
      title={`Add media to ${entityPresentationSnapshot(entity).primaryTitle}`}
      state={state}
      submitLabel={selected.size ? `Add ${countAssets(selected.size)}` : 'Add'}
      canSubmit={selected.size > 0}
      onSubmit={() => link([...selected.values()], [entityRef])}
      onStop={stop}
      onClose={onClose}
    >
      <Flex direction="column" gap="4">
        <SearchField
          aria-label="Search media"
          placeholder="Title, tag, camera…"
          value={text}
          onChange={setText}
        />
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
            <Skeleton style={{ width: '100%', height: 160 }} />
          </div>
        )}
        {value?.assets.length === 0 && (
          <Text role="status" color="secondary">
            There are no other media assets{text.trim() && ' like that'}.
          </Text>
        )}
        {value && value.assets.length > 0 && (
          <ul
            aria-label="Media assets to add"
            aria-busy={loading}
            style={{
              display: 'grid',
              gap: 'var(--bui-space-2)',
              listStyle: 'none',
              margin: 0,
              padding: 0,
              maxHeight: 360,
              overflowY: 'auto',
            }}
          >
            {value.assets.map(({ asset, canEdit }) => {
              const ref = stringifyEntityRef(asset);
              return (
                <li key={ref}>
                  <Checkbox
                    isDisabled={!canEdit}
                    isSelected={selected.has(ref)}
                    onChange={isSelected => select(asset, isSelected)}
                  >
                    <Flex align="center" gap="3">
                      <div style={{ width: 80, flexShrink: 0 }}>
                        <AssetPicture
                          entity={asset}
                          canLoad={cookie.status === 'ready'}
                          iconSize={24}
                        />
                      </div>
                      <span style={{ overflowWrap: 'anywhere' }}>
                        {titleOf(asset)}
                        {!canEdit && (
                          <Text variant="body-small" color="secondary">
                            {" (you can't edit it)"}
                          </Text>
                        )}
                      </span>
                    </Flex>
                  </Checkbox>
                </li>
              );
            })}
          </ul>
        )}
        {value?.hasMore && (
          <Text variant="body-small" color="secondary">
            There are more. Search to find them.
          </Text>
        )}
      </Flex>
    </LinkDialog>
  );
}
