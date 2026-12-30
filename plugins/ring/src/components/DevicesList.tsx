import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import {
  CATALOG_FILTER_EXISTS,
  catalogApiRef,
  entityRouteParams,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { Cell, CellText, ColumnConfig, Table, Text } from '@backstage/ui';
import {
  getRingDeviceId,
  isRingDevice,
  RING_DEVICE_ID_ANNOTATION,
  RingDevice,
} from '@beverts312/backstage-plugin-ring-common';
import useAsync from 'react-use/esm/useAsync';
import { DEVICE_TYPES } from '../format';
import { OnlineStatus } from './OnlineStatus';

/** The doorbells and cameras, with links to those that are in the catalog. */
export function DevicesList({ devices }: { devices: RingDevice[] }) {
  const catalogApi = useApi(catalogApiRef);
  const entityLink = useRouteRef(entityRouteRef);
  const { value: entities } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: {
        kind: 'Resource',
        [`metadata.annotations.${RING_DEVICE_ID_ANNOTATION}`]:
          CATALOG_FILTER_EXISTS,
      },
      fields: ['kind', 'metadata', 'spec.type'],
    });
    return new Map(
      items
        .filter(isRingDevice)
        .map(entity => [getRingDeviceId(entity), entity]),
    );
  }, [catalogApi]);

  const columns: ColumnConfig<RingDevice & { id: string }>[] = [
    {
      id: 'name',
      label: 'Name',
      minWidth: 180,
      isRowHeader: true,
      cell: ({ deviceId, name }) => {
        const entity = entities?.get(deviceId);
        return (
          <CellText
            title={name}
            href={entity && entityLink?.(entityRouteParams(entity))}
          />
        );
      },
    },
    {
      id: 'status',
      label: 'Status',
      minWidth: 150,
      cell: device => (
        <Cell>
          <OnlineStatus device={device} />
        </Cell>
      ),
    },
    {
      id: 'type',
      label: 'Type',
      minWidth: 110,
      cell: ({ type }) => <CellText title={DEVICE_TYPES[type]} />,
    },
    {
      id: 'power',
      label: 'Power',
      minWidth: 110,
      cell: ({ hasBattery }) => (
        <CellText title={hasBattery ? 'Battery' : 'Mains'} />
      ),
    },
  ];
  return (
    <Table
      columnConfig={columns}
      data={devices.map(device => ({ ...device, id: device.deviceId }))}
      pagination={{ type: 'none' }}
      emptyState={
        <Text color="secondary" role="status">
          There are no doorbells or cameras. Ring leaves out those that you
          didn't share with the app, and those with end-to-end encryption.
        </Text>
      }
    />
  );
}
