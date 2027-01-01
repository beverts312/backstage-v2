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
  MediaFilesystemInfo,
  MediaStorageInfo,
} from '@beverts312/backstage-plugin-media-common';
import {
  getBucketLocation,
  getFilesystemMounts,
  getFilesystemServer,
} from '@beverts312/backstage-plugin-storage-common';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { mediaApiRef } from '../api';
import { messageOf } from './EditAsset/useSave';
import { useCanScan, useStartScan } from './Scans/useStartScan';
import { StorageUsage } from './StorageUsage';

const BUCKET = { kind: 'Resource', 'spec.type': 'bucket' };
/**
 * Buckets with one of these are listed. The catalog can't look for `spec.media` itself, so
 * one that only has settings for a custom workflow isn't.
 */
const MEDIA_FIELDS = [
  'store',
  ...['proxy', 'thumbnail', 'metadata'].map(id => `workflows.${id}.automatic`),
  ...['thumbnails.bucket', 'proxies.bucket'],
];

const PROVIDERS = { aws: 'Amazon S3', google: 'Google Cloud Storage' };

const COLUMNS = [
  { id: 'bucket', label: 'Bucket' },
  { id: 'use', label: 'Used for' },
  { id: 'provider', label: 'Provider' },
  { id: 'region', label: 'Region' },
];

const FILESYSTEM_COLUMNS = [
  { id: 'name', label: 'File system' },
  { id: 'server', label: 'Server' },
  { id: 'protocol', label: 'Protocol' },
  { id: 'path', label: 'Mounted at' },
  { id: 'status', label: 'Status' },
];

/** The last column, for those who may scan. */
const SCAN_COLUMN = { id: 'scan', label: 'Find files to import' };

/** Undefined for those who may not scan. */
type Scan = ReturnType<typeof useStartScan> | undefined;

function ScanCell(props: { entity?: Entity; isOff?: boolean; scan: Scan }) {
  const { entity, isOff, scan } = props;
  if (!entity || !scan) {
    return null;
  }
  const ref = stringifyEntityRef(entity);
  return (
    <Button
      size="small"
      variant="secondary"
      aria-label={`Scan ${entity.metadata.title ?? entity.metadata.name}`}
      isDisabled={isOff || scan.starting !== undefined}
      isPending={scan.starting === ref}
      onPress={() => scan.start(ref)}
    >
      Scan
    </Button>
  );
}

interface MediaFilesystem extends MediaFilesystemInfo {
  entity: Entity;
}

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

/** What assets call the bucket, if it is a media store, and whether it has settings. */
function describeStore(entity: Entity): string[] {
  const media = entity.spec?.media as
    | { store?: unknown; path?: unknown; [key: string]: unknown }
    | undefined;
  const uses: string[] = [];
  if (typeof media?.store === 'string') {
    uses.push(
      typeof media.path === 'string' && media.path
        ? `Store ${media.store}, in ${media.path}`
        : `Store ${media.store}`,
    );
  }
  if (media?.workflows || media?.thumbnails || media?.proxies) {
    uses.push('Own settings');
  }
  return uses;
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
          ...MEDIA_FIELDS.map(field => ({
            ...BUCKET,
            [`spec.media.${field}`]: CATALOG_FILTER_EXISTS,
          })),
        ],
      }),
    ]);
    const uses = readDefaults(info);
    const refs = [...uses.keys()];
    const mounted = info.fileSystems ?? [];
    const entityRefs = [...refs, ...mounted.map(({ ref }) => ref)];
    const { items } = entityRefs.length
      ? await catalogApi.getEntitiesByRefs({ entityRefs })
      : { items: [] };
    // Without those that the user may not see.
    const fileSystems = mounted.flatMap((filesystem, i): MediaFilesystem[] => {
      const entity = items[refs.length + i];
      return entity ? [{ ...filesystem, entity }] : [];
    });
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
    return { defaults, others, fileSystems };
  }, [mediaApi, catalogApi]);
}

function Buckets(props: {
  title: string;
  description: string;
  none: string;
  buckets: MediaBucket[];
  scan: Scan;
}) {
  const { title, description, none, buckets, scan } = props;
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
            <TableHeader columns={scan ? [...COLUMNS, SCAN_COLUMN] : COLUMNS}>
              {({ id, label }) => (
                <Column id={id} isRowHeader={id === 'bucket'}>
                  {label}
                </Column>
              )}
            </TableHeader>
            <TableBody dependencies={[scan]}>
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
                    {scan && (
                      <Cell>
                        <ScanCell entity={entity} scan={scan} />
                      </Cell>
                    )}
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

/** The file systems that Backstage mounts, and whether they are there. */
function Filesystems(props: { fileSystems: MediaFilesystem[]; scan: Scan }) {
  const { fileSystems, scan } = props;
  return (
    <Flex direction="column" gap="3">
      <Flex direction="column" gap="1">
        <Text as="h2" variant="title-x-small">
          File systems
        </Text>
        <Text as="p" color="secondary">
          Mounted to Backstage, such as from a NAS. Storage admins can import
          files on the Objects tab of their pages.
        </Text>
      </Flex>
      <div style={{ overflowX: 'auto' }}>
        <TableRoot style={{ minWidth: 640 }} aria-label="File systems">
          <TableHeader
            columns={
              scan ? [...FILESYSTEM_COLUMNS, SCAN_COLUMN] : FILESYSTEM_COLUMNS
            }
          >
            {({ id, label }) => (
              <Column id={id} isRowHeader={id === 'name'}>
                {label}
              </Column>
            )}
          </TableHeader>
          <TableBody dependencies={[scan]}>
            {fileSystems.map(({ ref, entity, isAvailable }) => {
              const server = getFilesystemServer(entity);
              const { protocol } = entity.spec as { protocol?: string };
              const paths = getFilesystemMounts(entity).map(m => m.path);
              return (
                <Row key={ref} id={ref} textValue={entity.metadata.name}>
                  <Cell>
                    <EntityRefLink entityRef={entity} hideIcon />
                    <Text as="p" variant="body-small" color="secondary">
                      {entity.metadata.description}
                    </Text>
                  </Cell>
                  <Cell>
                    {server ? (
                      <EntityRefLink entityRef={server} hideIcon />
                    ) : (
                      <Text>—</Text>
                    )}
                  </Cell>
                  <Cell>
                    <Text>{protocol?.toUpperCase() ?? '—'}</Text>
                  </Cell>
                  <Cell>
                    <Text>{[...new Set(paths)].join(', ')}</Text>
                  </Cell>
                  <Cell>
                    <Text color={isAvailable ? 'primary' : 'danger'}>
                      {isAvailable ? 'Mounted' : 'Not available'}
                    </Text>
                  </Cell>
                  {scan && (
                    <Cell>
                      <ScanCell
                        entity={entity}
                        isOff={!isAvailable}
                        scan={scan}
                      />
                    </Cell>
                  )}
                </Row>
              );
            })}
          </TableBody>
        </TableRoot>
      </div>
    </Flex>
  );
}

/** How much media there is where, where Backstage puts files of assets, and other buckets and file systems for media. */
export function StorageTab() {
  const { value, error, loading, retry } = useMediaBuckets();
  const startScan = useStartScan();
  const scan = useCanScan() ? startScan : undefined;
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
          <StorageUsage />
          {scan?.error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="The scan could not start"
              description={messageOf(scan.error)}
            />
          )}
          <Buckets
            title="Default buckets"
            description="Where Backstage puts imported assets, and what workflows make."
            none="No default buckets are set in media.defaults of the app config."
            buckets={value.defaults}
            scan={scan}
          />
          <Buckets
            title="Other media buckets"
            description={`Media stores, and buckets with the annotation ${MEDIA_RELATED_ANNOTATION}: 'true'.`}
            none="There are no other media buckets that you can see."
            buckets={value.others}
            scan={scan}
          />
          {value.fileSystems.length > 0 && (
            <Filesystems fileSystems={value.fileSystems} scan={scan} />
          )}
        </Flex>
      )}
    </Content>
  );
}
