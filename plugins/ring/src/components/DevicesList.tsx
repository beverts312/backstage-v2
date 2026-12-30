import {
  Entity,
  RELATION_PART_OF,
  stringifyEntityRef,
} from '@backstage/catalog-model';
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
  const { value: found } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: [
        {
          kind: 'Resource',
          [`metadata.annotations.${RING_DEVICE_ID_ANNOTATION}`]:
            CATALOG_FILTER_EXISTS,
        },
        { kind: 'Place' },
      ],
      fields: ['kind', 'metadata', 'spec.type', 'relations'],
    });
    return {
      entities: new Map(
        items
          .filter(isRingDevice)
          .map(entity => [getRingDeviceId(entity), entity]),
      ),
      places: new Map(
        items
          .filter(({ kind }) => kind === 'Place')
          .map(entity => [stringifyEntityRef(entity), entity]),
      ),
    };
  }, [catalogApi]);
  const linkTo = (entity?: Entity) =>
    entity && entityLink?.(entityRouteParams(entity));
  const placeOf = (entity: Entity) =>
    entity.relations?.flatMap(({ type, targetRef }) =>
      type === RELATION_PART_OF ? found?.places.get(targetRef) ?? [] : [],
    )[0];

  const columns: ColumnConfig<RingDevice & { id: string }>[] = [
    {
      id: 'name',
      label: 'Name',
      minWidth: 180,
      isRowHeader: true,
      cell: ({ deviceId, name }) => {
        const entity = found?.entities.get(deviceId);
        return <CellText title={name} href={linkTo(entity)} />;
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
    // Only of use with the places plugin.
    ...(found?.places.size
      ? [
          {
            id: 'location',
            label: 'Location',
            minWidth: 150,
            cell: ({ deviceId }: RingDevice) => {
              const entity = found.entities.get(deviceId);
              const place = entity && placeOf(entity);
              return place ? (
                <CellText
                  title={place.metadata.title ?? place.metadata.name}
                  href={linkTo(place)}
                />
              ) : (
                // Its page has the button for it.
                <CellText
                  title={entity ? 'Set location' : ''}
                  href={linkTo(entity)}
                />
              );
            },
          },
        ]
      : []),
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
