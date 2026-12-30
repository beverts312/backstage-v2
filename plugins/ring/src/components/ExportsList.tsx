import { useApi } from '@backstage/frontend-plugin-api';
import { CellText, ColumnConfig, Flex, Table, Text } from '@backstage/ui';
import {
  RingDevice,
  RingExport,
} from '@beverts312/backstage-plugin-ring-common';
import { useCallback } from 'react';
import { ringApiRef } from '../api';
import { formatTime, KINDS } from '../format';
import { useRingData } from '../useRingData';
import { ExportStatus } from './ExportStatus';
import { RingError } from './RingError';

const SHOWN = 20;

/** The last recordings that were copied to buckets, if any, also of older events. */
export function ExportsList({ devices }: { devices: RingDevice[] }) {
  const api = useApi(ringApiRef);
  const load = useCallback(() => api.listExports(), [api]);
  const { value, error, reload } = useRingData(load, { withExports: true });
  if (!error && !value?.length) {
    return null;
  }
  const names = new Map(devices.map(({ deviceId, name }) => [deviceId, name]));
  const columns: ColumnConfig<RingExport>[] = [
    {
      id: 'start',
      label: 'Time',
      minWidth: 210,
      isRowHeader: true,
      cell: ({ start, kind }) => (
        <CellText title={formatTime(start)} description={KINDS[kind]} />
      ),
    },
    {
      id: 'device',
      label: 'Device',
      minWidth: 150,
      cell: ({ deviceId }) => (
        <CellText title={names.get(deviceId) ?? 'Ring device'} />
      ),
    },
    {
      id: 'status',
      label: 'Recording',
      minWidth: 420,
      cell: item => <ExportStatus item={item} showFiles onChange={reload} />,
    },
  ];
  return (
    <Flex direction="column" gap="3">
      <Text as="h2" variant="title-x-small">
        Latest exports
      </Text>
      {error && <RingError error={error} title="Could not get the exports" />}
      {value && (
        <Table
          columnConfig={columns}
          data={value.slice(0, SHOWN)}
          pagination={{ type: 'none' }}
        />
      )}
    </Flex>
  );
}
