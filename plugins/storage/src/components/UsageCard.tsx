import { DEFAULT_NAMESPACE } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Card,
  CardBody,
  CardHeader,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import { BucketUsage } from '@beverts312/backstage-plugin-storage-common';
import { useEffect, useState } from 'react';
import { BucketName, storageApiRef } from '../api';
import {
  formatCost,
  formatSize,
  formatStorageClass,
  messageOf,
} from './format';

/** The size of a bucket. Undefined while it loads. */
function useUsage({ namespace, name }: BucketName) {
  const storageApi = useApi(storageApiRef);
  const [state, setState] = useState<{ usage?: BucketUsage; error?: Error }>(
    {},
  );
  useEffect(() => {
    let isCurrent = true;
    setState({});
    storageApi.getUsage({ namespace, name }).then(
      usage => isCurrent && setState({ usage }),
      error => isCurrent && setState({ error }),
    );
    return () => {
      isCurrent = false;
    };
  }, [storageApi, namespace, name]);
  return state;
}

function Figure(props: { label: string; value: string }) {
  return (
    <Flex direction="column" gap="1">
      <Text variant="body-small" color="secondary">
        {props.label}
      </Text>
      <Text variant="title-small">{props.value}</Text>
    </Flex>
  );
}

function Usage({ usage }: { usage: BucketUsage }) {
  const { reportedAt, bytes, classes, monthlyCost } = usage;
  if (!reportedAt) {
    return (
      <Text as="p" color="secondary">
        No size reported yet. That can take a day for a new bucket, and empty
        ones may have none.
      </Text>
    );
  }
  return (
    <Flex direction="column" gap="4">
      <Flex gap="6" style={{ flexWrap: 'wrap' }}>
        <Figure label="Size" value={formatSize(bytes)} />
        <Figure
          label="Estimated cost per month"
          value={
            monthlyCost === undefined ? 'Unknown' : formatCost(monthlyCost)
          }
        />
      </Flex>
      {classes.length > 0 && (
        <dl
          aria-label="By storage class"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr max-content max-content',
            gap: '8px 16px',
            margin: 0,
          }}
        >
          {classes.map(({ storageClass, bytes: size, monthlyCost: cost }) => (
            <div key={storageClass} style={{ display: 'contents' }}>
              <dt>
                <Text>{formatStorageClass(storageClass)}</Text>
              </dt>
              <dd style={{ margin: 0, textAlign: 'end' }}>
                <Text>{formatSize(size)}</Text>
              </dd>
              <dd style={{ margin: 0, textAlign: 'end' }}>
                <Text color={cost === undefined ? 'secondary' : 'primary'}>
                  {cost === undefined ? 'No known price' : formatCost(cost)}
                </Text>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <Text as="p" variant="body-small" color="secondary">
        Reported {new Date(reportedAt).toLocaleString()}, and updated daily.
        With old versions and unfinished uploads. The cost is from list prices
        in USD, without requests, retrieval, traffic, minimum storage durations,
        discounts and free tiers.
      </Text>
    </Flex>
  );
}

/** Card with how large a bucket is, and about what that costs. */
export function UsageCard() {
  const { entity } = useEntity();
  const { namespace = DEFAULT_NAMESPACE, name } = entity.metadata;
  const { usage, error } = useUsage({ namespace, name });
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Storage
        </Text>
      </CardHeader>
      <CardBody>
        {usage && <Usage usage={usage} />}
        {error && (
          <Alert
            status="warning"
            icon
            role="alert"
            title="Could not get the size"
            description={messageOf(error)}
          />
        )}
        {!usage && !error && (
          <Flex direction="column" gap="2" role="status" aria-label="Loading">
            <Skeleton height={20} />
            <Skeleton height={20} width="60%" />
          </Flex>
        )}
      </CardBody>
    </Card>
  );
}
