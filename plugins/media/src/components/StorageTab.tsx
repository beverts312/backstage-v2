import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { CATALOG_FILTER_EXISTS } from '@backstage/catalog-client';
import { Content } from '@backstage/core-components';
import { useApi } from '@backstage/frontend-plugin-api';
import { EntityRefLink, catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Cell,
  Column,
  Flex,
  Row,
  Skeleton,
  TableBody,
  TableHeader,
  TableRoot,
  Text,
} from '@backstage/ui';
import {
  MEDIA_RELATED_ANNOTATION,
  MediaStorageInfo,
} from '@beverts312/backstage-plugin-media-common';
import { getBucketLocation } from '@beverts312/backstage-plugin-storage-common';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { mediaApiRef } from '../api';
import { messageOf } from './EditAsset/useSave';

const BUCKET = { kind: 'Resource', 'spec.type': 'bucket' };

const PROVIDERS = { aws: 'Amazon S3', google: 'Google Cloud Storage' };

const COLUMNS = [
  { id: 'bucket', label: 'Bucket' },
  { id: 'use', label: 'Used for' },
  { id: 'provider', label: 'Provider' },
  { id: 'region', label: 'Region' },
];

interface MediaBucket {
  ref: string;
  /** Undefined if it isn't in the catalog, or the user may not see it. */
  entity?: Entity;
  uses: string[];
}

/** Each default bucket once, with all that it is for. */
function readDefaults(info: MediaStorageInfo): Map<string, string[]> {
  const defaults = new Map<string, string[]>();
  const add = (ref: string | undefined, use: string) => {
    if (ref) {
      defaults.set(ref, [...(defaults.get(ref) ?? []), use]);
    }
  };
  add(info.entityBucket, 'Imported assets');
  add(info.thumbnailBucket, 'Thumbnails');
  add(info.proxyBucket, 'Proxies');
  return defaults;
}

/** What assets call the bucket, if it is a media store. */
function describeStore(entity: Entity): string[] {
  const media = entity.spec?.media as
    | { store?: unknown; path?: unknown }
    | undefined;
  if (typeof media?.store !== 'string') {
    return [];
  }
  return [
    typeof media.path === 'string' && media.path
      ? `Store ${media.store}, in ${media.path}`
      : `Store ${media.store}`,
  ];
}

const nameOf = ({ entity, ref }: MediaBucket) =>
  entity?.metadata.title ?? entity?.metadata.name ?? ref;

function useMediaBuckets() {
  const mediaApi = useApi(mediaApiRef);
  const catalogApi = useApi(catalogApiRef);
  return useAsyncRetry(async () => {
    const [info, { items: related }] = await Promise.all([
      mediaApi.getStorageInfo(),
      catalogApi.getEntities({
        filter: [
          {
            ...BUCKET,
            [`metadata.annotations.${MEDIA_RELATED_ANNOTATION}`]: 'true',
          },
          { ...BUCKET, 'spec.media.store': CATALOG_FILTER_EXISTS },
        ],
      }),
    ]);
    const uses = readDefaults(info);
    const refs = [...uses.keys()];
    const { items } = refs.length
      ? await catalogApi.getEntitiesByRefs({ entityRefs: refs })
      : { items: [] };
    const defaults = refs.map((ref, index): MediaBucket => {
      const entity = items[index];
      return {
        ref,
        entity,
        uses: [...uses.get(ref)!, ...(entity ? describeStore(entity) : [])],
      };
    });
    const others = related
      .map(
        (entity): MediaBucket => ({
          ref: stringifyEntityRef(entity),
          entity,
          uses: describeStore(entity),
        }),
      )
      .filter(({ ref }) => !uses.has(ref))
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    return { defaults, others };
  }, [mediaApi, catalogApi]);
}

function Buckets(props: {
  title: string;
  description: string;
  none: string;
  buckets: MediaBucket[];
}) {
  const { title, description, none, buckets } = props;
  return (
    <Flex direction="column" gap="3">
      <Flex direction="column" gap="1">
        <Text as="h2" variant="title-x-small">
          {title}
        </Text>
        <Text as="p" color="secondary">
          {description}
        </Text>
      </Flex>
      {buckets.length === 0 ? (
        <Text as="p">{none}</Text>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          {/* Scrolls sideways on a phone. */}
          <TableRoot style={{ minWidth: 640 }} aria-label={title}>
            <TableHeader columns={COLUMNS}>
              {({ id, label }) => (
                <Column id={id} isRowHeader={id === 'bucket'}>
                  {label}
                </Column>
              )}
            </TableHeader>
            <TableBody>
              {buckets.map(bucket => {
                const { ref, entity, uses } = bucket;
                const location = entity && getBucketLocation(entity);
                return (
                  <Row key={ref} id={ref} textValue={nameOf(bucket)}>
                    <Cell>
                      {entity ? (
                        <EntityRefLink entityRef={entity} hideIcon />
                      ) : (
                        <Text>{ref}</Text>
                      )}
                      <Text as="p" variant="body-small" color="secondary">
                        {entity
                          ? entity.metadata.description
                          : "Not in the catalog, or you can't see it"}
                      </Text>
                    </Cell>
                    <Cell>
                      <Text>{uses.join(', ') || '—'}</Text>
                    </Cell>
                    <Cell>
                      <Text>{location ? PROVIDERS[location.vendor] : '—'}</Text>
                    </Cell>
                    <Cell>
                      <Text>{location?.region ?? '—'}</Text>
                    </Cell>
                  </Row>
                );
              })}
            </TableBody>
          </TableRoot>
        </div>
      )}
    </Flex>
  );
}

/** The buckets that Backstage puts files of assets in, and others that are for media. */
export function StorageTab() {
  const { value, error, loading, retry } = useMediaBuckets();
  return (
    <Content>
      {error && !loading && (
        <Alert
          status="danger"
          role="alert"
          title="The storage locations can't be loaded right now"
          description={messageOf(error)}
          customActions={
            <Button size="small" variant="secondary" onPress={retry}>
              Try again
            </Button>
          }
        />
      )}
      {loading && !value && (
        <div role="status" aria-label="Loading">
          <Skeleton style={{ width: '100%', height: 160 }} />
        </div>
      )}
      {value && !error && (
        <Flex direction="column" gap="8">
          <Buckets
            title="Default buckets"
            description="Where Backstage puts imported assets, and what workflows make."
            none="No default buckets are set in media.defaults of the app config."
            buckets={value.defaults}
          />
          <Buckets
            title="Other media buckets"
            description={`Media stores, and buckets with the annotation ${MEDIA_RELATED_ANNOTATION}: 'true'.`}
            none="There are no other media buckets that you can see."
            buckets={value.others}
          />
        </Flex>
      )}
    </Content>
  );
}
