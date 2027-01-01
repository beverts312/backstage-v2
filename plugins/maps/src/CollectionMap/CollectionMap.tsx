import { stringifyEntityRef } from '@backstage/catalog-model';
import { configApiRef, useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef, useEntity } from '@backstage/plugin-catalog-react';
import { Alert, Flex, Skeleton, Text } from '@backstage/ui';
import { LocatedMedia } from '@beverts312/backstage-plugin-maps-common';
import { MEDIA_ASSET_KIND } from '@beverts312/backstage-plugin-media-common';
import { useMemo, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { mapsApiRef } from '../api';
import { MapAlert } from '../MapPage/MapAlert';
import { MapFrame } from '../MapPage/MapFrame';
import { getAssets, groupMedia } from '../MapPage/markers';
import { MediaList } from '../MapPage/MediaList';
import { MediaSelection } from '../MapPage/MediaSelection';

const NO_GROUPS: [] = [];

function getSummary(located: number, total: number) {
  if (total === 0) {
    return 'There are no assets in this collection';
  }
  return total === 1
    ? `${located} of 1 asset has a location`
    : `${located} of ${total} assets have a location`;
}

function MapWithList({ media }: { media: LocatedMedia[] }) {
  const isSetUp = useApi(configApiRef).has('maps.javascript.mapId');
  const [hasFailed, setHasFailed] = useState(false);
  const hasMap = isSetUp && !hasFailed;
  const [selected, setSelected] = useState<{
    ids: string[];
    zoomTo?: number;
  }>();
  const groups = useMemo(() => groupMedia(media), [media]);
  const chosen = useMemo(
    () => getAssets(groups, selected?.ids),
    [groups, selected?.ids],
  );

  const show = (asset: LocatedMedia) => {
    const group = groups.find(each => each.assets.includes(asset))!;
    setSelected(now => ({ ids: [group.id], zoomTo: (now?.zoomTo ?? 0) + 1 }));
  };

  return (
    <>
      <MapAlert isSetUp={isSetUp} hasFailed={hasFailed} />
      <Flex gap="4" align="start" style={{ flexWrap: 'wrap' }}>
        {hasMap && (
          <div style={{ flex: '2 1 20rem', minWidth: 0, height: '65vh' }}>
            <MapFrame
              groups={NO_GROUPS}
              media={groups}
              selectedMedia={selected?.ids}
              zoomTo={selected?.zoomTo}
              onSelect={() => {}}
              onSelectMedia={ids => setSelected(now => ({ ...now, ids }))}
              onFailed={() => setHasFailed(true)}
            />
          </div>
        )}
        <Flex
          direction="column"
          gap="4"
          style={{ flex: '1 1 18rem', minWidth: 0 }}
        >
          {hasMap && chosen.length > 0 && (
            <MediaSelection
              assets={chosen}
              onClose={() => setSelected(undefined)}
            />
          )}
          <MediaList
            label="Assets with a location"
            assets={media}
            onShow={hasMap ? show : undefined}
          />
        </Flex>
      </Flex>
    </>
  );
}

/** Where the media assets in the collection were recorded, of those that the user may view. */
export function CollectionMap() {
  const { entity } = useEntity();
  const mapsApi = useApi(mapsApiRef);
  const catalogApi = useApi(catalogApiRef);
  const entityRef = stringifyEntityRef(entity);
  const { value, error } = useAsync(async () => {
    const [media, { totalItems }] = await Promise.all([
      mapsApi.getMedia(entityRef),
      // Only to count them. The catalog leaves out those that the user may not view.
      catalogApi.queryEntities({
        filter: { kind: MEDIA_ASSET_KIND, 'spec.relatedTo': entityRef },
        fields: ['metadata.name'],
        limit: 1,
      }),
    ]);
    return { media, totalItems };
  }, [mapsApi, catalogApi, entityRef]);

  if (error) {
    return (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not load where the assets were recorded"
        description={error.message}
      />
    );
  }
  if (!value) {
    return (
      <Skeleton
        width="100%"
        height={400}
        role="status"
        aria-label="Loading where the assets were recorded"
      />
    );
  }
  const { media, totalItems } = value;
  return (
    <Flex direction="column" gap="4">
      <Text as="p" color="secondary">
        {getSummary(media.length, totalItems)}
      </Text>
      {media.length > 0 && <MapWithList media={media} />}
    </Flex>
  );
}
