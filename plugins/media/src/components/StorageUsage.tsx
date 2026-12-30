import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { useApi } from '@backstage/frontend-plugin-api';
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
  MediaLocationUsage,
  MediaStorageUsage,
} from '@beverts312/backstage-plugin-media-common';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { mediaApiRef } from '../api';
import { formatCost, formatShare, formatSize } from '../format';
import { messageOf } from './EditAsset/useSave';

/**
 * For the slices, in this order. Neighbors can be told apart with any color vision, on
 * light and dark, also the last and the first.
 */
const COLORS = [
  'light-dark(#257de0, #338ced)',
  'light-dark(#f47230, #e76624)',
  'light-dark(#00b894, #00a888)',
  'light-dark(#f2a600, #d28e05)',
  'light-dark(#ee7fac, #e24d8b)',
  'light-dark(#008a17, #0aac23)',
];
const OTHER_COLOR = 'var(--bui-fg-disabled)';

const PROVIDERS = {
  s3: 'S3',
  gcs: 'Google Cloud Storage',
  file: 'File system',
};

interface Slice {
  name: string;
  bytes: number;
  color: string;
}

/** The color of each location, the largest first. Small ones share the last. */
function colorOf(index: number, count: number): string {
  const own = count > COLORS.length ? COLORS.length - 1 : COLORS.length;
  return index < own ? COLORS[index] : OTHER_COLOR;
}

function toSlices(locations: MediaLocationUsage[]): Slice[] {
  const slices: Slice[] = [];
  locations.forEach(({ name, bytes }, index) => {
    const color = colorOf(index, locations.length);
    const last = slices[slices.length - 1];
    if (color === OTHER_COLOR && last?.color === color) {
      last.bytes += bytes;
    } else {
      slices.push({
        name: color === OTHER_COLOR ? 'Other locations' : name,
        ...{ bytes, color },
      });
    }
  });
  return slices.filter(({ bytes }) => bytes > 0);
}

/** A point on the edge of the pie, from the top and clockwise. */
function pointAt(share: number): string {
  const angle = 2 * Math.PI * share;
  return `${100 * Math.sin(angle)} ${-100 * Math.cos(angle)}`;
}

/** How the size is spread over the locations. The table beside it has the numbers. */
function Pie({ slices, total }: { slices: Slice[]; total: number }) {
  let start = 0;
  return (
    <svg
      viewBox="-102 -102 204 204"
      role="img"
      aria-label={`Share of each storage location: ${slices
        .map(({ name, bytes }) => `${name} ${formatShare(bytes / total)}`)
        .join(', ')}`}
      style={{ width: 200, height: 200, flexShrink: 0 }}
    >
      {slices.map(({ name, bytes, color }, index) => {
        const share = bytes / total;
        const from = start;
        start += share;
        const title = (
          <title>{`${name}: ${formatSize(bytes)}, ${formatShare(
            share,
          )}`}</title>
        );
        // An arc that ends where it starts would be nothing.
        return slices.length === 1 ? (
          <circle key={index} r={100} style={{ fill: color }}>
            {title}
          </circle>
        ) : (
          <path
            key={index}
            d={`M 0 0 L ${pointAt(from)} A 100 100 0 ${
              share > 0.5 ? 1 : 0
            } 1 ${pointAt(start)} Z`}
            style={{ fill: color, stroke: 'var(--bui-bg-app)', strokeWidth: 2 }}
          >
            {title}
          </path>
        );
      })}
    </svg>
  );
}

const isBucket = ({ type }: MediaLocationUsage) =>
  type === 's3' || type === 'gcs';

/** Whether the size of at least one file is known. */
const hasSize = ({ files, unsizedFiles }: MediaLocationUsage) =>
  files > unsizedFiles;

function describeCost(location: MediaLocationUsage): string {
  const { monthlyCost } = location;
  if (monthlyCost !== undefined) {
    return formatCost(monthlyCost);
  }
  if (!isBucket(location)) {
    return '—';
  }
  return hasSize(location) ? 'No known price' : 'Unknown';
}

const countFiles = (count: number) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? 'file' : 'files'}`;

function Usage({ usage }: { usage: MediaStorageUsage }) {
  const { locations, hasCosts } = usage;
  if (!locations.length) {
    return <Text as="p">There are no media files that you can see.</Text>;
  }
  const sum = (get: (location: MediaLocationUsage) => number | undefined) =>
    locations.reduce((total, location) => total + (get(location) ?? 0), 0);
  const total = sum(({ bytes }) => bytes);
  const unsized = sum(({ unsizedFiles }) => unsizedFiles);
  const unpriced = locations.filter(
    l => isBucket(l) && hasSize(l) && l.monthlyCost === undefined,
  ).length;
  const isPriced = locations.some(l => l.monthlyCost !== undefined);
  const columns = [
    { id: 'location', label: 'Location' },
    { id: 'provider', label: 'Provider' },
    { id: 'files', label: 'Files' },
    { id: 'size', label: 'Size' },
    { id: 'share', label: 'Share' },
    ...(hasCosts ? [{ id: 'cost', label: 'Monthly cost' }] : []),
  ];
  return (
    <Flex direction="column" gap="3">
      <Text as="p">
        <strong>{formatSize(total)}</strong> in {countFiles(sum(l => l.files))}
        {hasCosts && isPriced && (
          <>
            . Estimated cost:{' '}
            <strong>{formatCost(sum(l => l.monthlyCost))} a month</strong>
          </>
        )}
      </Text>
      <Flex align="center" gap="6" style={{ flexWrap: 'wrap' }}>
        {total > 0 && <Pie slices={toSlices(locations)} total={total} />}
        <div style={{ flex: '1 1 480px', minWidth: 0, overflowX: 'auto' }}>
          <TableRoot style={{ minWidth: 640 }} aria-label="Media files">
            <TableHeader columns={columns}>
              {({ id, label }) => (
                <Column id={id} isRowHeader={id === 'location'}>
                  {label}
                </Column>
              )}
            </TableHeader>
            <TableBody>
              {locations.map((location, index) => {
                const { id, name, ref, type, files, bytes } = location;
                return (
                  <Row key={id} id={id} textValue={name}>
                    <Cell>
                      <Flex align="center" gap="2">
                        <span
                          aria-hidden
                          style={{
                            ...{ width: 12, height: 12, flexShrink: 0 },
                            borderRadius: 'var(--bui-radius-1)',
                            background: colorOf(index, locations.length),
                          }}
                        />
                        {ref ? (
                          <EntityRefLink entityRef={ref} hideIcon>
                            {name}
                          </EntityRefLink>
                        ) : (
                          <Text>{name}</Text>
                        )}
                      </Flex>
                    </Cell>
                    <Cell>
                      <Text>{type ? PROVIDERS[type] : '—'}</Text>
                    </Cell>
                    <Cell>
                      <Text>{files.toLocaleString('en-US')}</Text>
                    </Cell>
                    <Cell>
                      <Text>
                        {hasSize(location) ? formatSize(bytes) : 'Unknown'}
                      </Text>
                    </Cell>
                    <Cell>
                      <Text>
                        {total && hasSize(location)
                          ? formatShare(bytes / total)
                          : '—'}
                      </Text>
                    </Cell>
                    {hasCosts && (
                      <Cell>
                        <Text>{describeCost(location)}</Text>
                      </Cell>
                    )}
                  </Row>
                );
              })}
            </TableBody>
          </TableRoot>
        </div>
      </Flex>
      <Text as="p" variant="body-small" color="secondary">
        {unsized > 0 &&
          `Without ${countFiles(unsized)} whose size isn't in the catalog. `}
        {hasCosts &&
          isPriced &&
          unpriced > 0 &&
          `The total cost leaves out ${unpriced} ${
            unpriced === 1 ? 'bucket' : 'buckets'
          } without a known price. `}
        {hasCosts &&
          "Costs are for storing these files, at the prices in USD for the bucket's default storage class. They leave out requests, retrieval, traffic, discounts and free tiers."}
      </Text>
    </Flex>
  );
}

/** How much the files of media assets take up in each storage location. */
export function StorageUsage() {
  const mediaApi = useApi(mediaApiRef);
  const { value, error, loading, retry } = useAsyncRetry(
    () => mediaApi.getStorageUsage(),
    [mediaApi],
  );
  return (
    <Flex direction="column" gap="3">
      <Flex direction="column" gap="1">
        <Text as="h2" variant="title-x-small">
          Media files
        </Text>
        <Text as="p" color="secondary">
          What the assets that you can see take up. Other files in these places
          don't count.
        </Text>
      </Flex>
      {error && !loading && (
        <Alert
          status="warning"
          role="alert"
          title="The sizes can't be loaded right now"
          description={messageOf(error)}
          customActions={
            <Button size="small" variant="secondary" onPress={retry}>
              Try again
            </Button>
          }
        />
      )}
      {loading && !value && (
        <div role="status" aria-label="Loading sizes">
          <Skeleton style={{ width: '100%', height: 200 }} />
        </div>
      )}
      {value && !error && <Usage usage={value} />}
    </Flex>
  );
}
