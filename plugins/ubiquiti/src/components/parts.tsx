import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  Alert,
  Card,
  CardBody,
  CardHeader,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import { UbiquitiDeviceType } from '@beverts312/backstage-plugin-ubiquiti-common';
import { CSSProperties, ReactNode } from 'react';
import { DeviceStatuses } from '../useDeviceStatuses';

/** What each type of device is called, one and several. */
export const DEVICE_TYPES: Record<UbiquitiDeviceType, [string, string]> = {
  router: ['Router', 'Routers'],
  switch: ['Switch', 'Switches'],
  'access-point': ['Access point', 'Access points'],
};

/** The type of a device's entity. */
export const typeOf = (entity: Entity) =>
  String(entity.spec?.type).replace('ubiquiti-', '') as UbiquitiDeviceType;

export function InfoCard(props: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <Flex justify="between" align="center" gap="3">
          <Text as="h3" variant="title-x-small">
            {props.title}
          </Text>
          {props.action}
        </Flex>
      </CardHeader>
      <CardBody>{props.children}</CardBody>
    </Card>
  );
}

/** Label and value. Those without a value are left out. */
export function Rows(props: {
  rows: Array<[label: string, value: ReactNode]>;
}) {
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: 'var(--bui-space-2) var(--bui-space-4)',
        margin: 0,
      }}
    >
      {props.rows
        .filter(([, value]) => value !== undefined)
        .map(([label, value]) => (
          <div key={label} style={{ display: 'contents' }}>
            <dt>
              <Text variant="body-small" color="secondary">
                {label}
              </Text>
            </dt>
            <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>
              <Text>{value}</Text>
            </dd>
          </div>
        ))}
    </dl>
  );
}

export const LIST: CSSProperties = { listStyle: 'none', margin: 0, padding: 0 };

/** A line of a list, which takes two lines where there is no room. */
export const LIST_ITEM: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'space-between',
  gap: 'var(--bui-space-1) var(--bui-space-4)',
  padding: 'var(--bui-space-2) 0',
  overflowWrap: 'anywhere',
};

export const loading = (
  <span role="status" aria-label="Loading">
    <Skeleton width={80} height={16} />
  </span>
);

/** `CONNECTION_INTERRUPTED` → `Connection interrupted`. */
function stateLabel(state: string) {
  const text = state.toLocaleLowerCase('en-US').replace(/_/g, ' ');
  return text.charAt(0).toLocaleUpperCase('en-US') + text.slice(1);
}

const STATE_COLORS: Record<string, 'success' | 'danger'> = {
  ONLINE: 'success',
  OFFLINE: 'danger',
  CONNECTION_INTERRUPTED: 'danger',
  ISOLATED: 'danger',
};

/** The live status of one device, in a word or two. */
export function DeviceState(props: {
  statuses: DeviceStatuses;
  macAddress: string;
}) {
  const { devices, error } = props.statuses;
  if (error) {
    return <Text color="secondary">Status not known</Text>;
  }
  if (!devices) {
    return loading;
  }
  const state = devices.get(props.macAddress)?.state;
  return state ? (
    <Text color={STATE_COLORS[state] ?? 'warning'}>{stateLabel(state)}</Text>
  ) : (
    <Text color="secondary">Not found in UniFi</Text>
  );
}

/** The backend's own message, rather than that a request failed. */
export const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

/** Why there is no live status, or whatever else is read from UniFi. */
export function StatusError(props: { error: Error; what?: string }) {
  const { error, what = 'live status' } = props;
  const response = ResponseError.is(error) ? error : undefined;
  switch (response?.statusCode) {
    case 403:
      return (
        <Alert
          status="info"
          icon
          mb="3"
          title={`You are not allowed to see the ${what}`}
        />
      );
    case 404:
      return (
        <Alert
          status="warning"
          icon
          mb="3"
          title="This site was not found in UniFi"
          description="It may have been removed there."
        />
      );
    case 503:
      return (
        <Alert
          status="warning"
          icon
          role="status"
          mb="3"
          title="The UniFi console can't be reached"
          description="This page shows more when it can."
        />
      );
    default:
      return (
        <Alert
          status="danger"
          icon
          role="alert"
          mb="3"
          title={`Could not get the ${what}`}
          description={messageOf(error)}
        />
      );
  }
}

export function CatalogError({ error }: { error: Error }) {
  return (
    <Alert
      status="danger"
      icon
      role="alert"
      title="Could not read the catalog"
      description={error.message}
    />
  );
}
