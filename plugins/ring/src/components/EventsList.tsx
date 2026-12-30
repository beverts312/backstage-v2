import { useApi, useAppSearchParams } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Button,
  Cell,
  CellText,
  ColumnConfig,
  Flex,
  Select,
  Table,
  Text,
} from '@backstage/ui';
import { useMediaImportDialog } from '@beverts312/backstage-plugin-media';
import {
  RingDevice,
  RingExport,
  RingEventKind,
  RingHistoryEvent,
  ringMediaReadPermission,
} from '@beverts312/backstage-plugin-ring-common';
import { useCallback, useState } from 'react';
import { ringApiRef } from '../api';
import { describeEvent, formatLength, formatTime, KINDS } from '../format';
import { useAssets } from '../useAssets';
import { useCanExport } from '../useCanExport';
import { useJustHappened, useRingData } from '../useRingData';
import { ExportDialog } from './ExportDialog';
import { ExportStatus } from './ExportStatus';
import {
  ExportedEvent,
  ImportRecordings,
  isExported,
} from './ImportRecordings';
import { RingError } from './RingError';
import { SnapshotDialog } from './Snapshot';

const ANY = 'any';

/** `value` is what is chosen, or undefined for any. */
function Filter(props: {
  label: string;
  options: Array<{ id: string; label: string }>;
  value?: string;
  onChange: (value?: string) => void;
}) {
  const { label, options, value, onChange } = props;
  return (
    <Select
      label={label}
      options={[{ id: ANY, label: 'Any' }, ...options]}
      value={value ?? ANY}
      onChange={key => onChange(key === ANY ? undefined : String(key))}
      style={{ flex: '0 1 220px' }}
    />
  );
}

function Events(props: {
  deviceId?: string;
  kind?: RingEventKind;
  /** The names of the devices, to show them. */
  names?: Map<string, string>;
}) {
  const { deviceId, kind, names } = props;
  const api = useApi(ringApiRef);
  const { allowed: canSeeMedia } = usePermission({
    permission: ringMediaReadPermission,
  });
  const canExport = useCanExport();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const canImport = useMediaImportDialog() !== undefined && canExport;
  const [toImport, setToImport] = useState<ExportedEvent[]>();
  const [toExport, setToExport] = useState<RingHistoryEvent[]>();
  /** Those of the pages up to this one, without the first. */
  const [cursors, setCursors] = useState<string[]>([]);
  const [opened, setOpened] = useState<RingHistoryEvent>();
  const cursor = cursors.at(-1);
  const load = useCallback(
    () =>
      api.listEvents({
        ...(deviceId && { deviceId }),
        ...(kind && { kind }),
        ...(cursor && { cursor }),
      }),
    [api, deviceId, kind, cursor],
  );
  const { value, error, isLoading, reload } = useRingData(load, {
    withExports: true,
  });
  // What can't be seen shouldn't be selected.
  const chosen = value?.items.filter(({ id }) => selected.has(id)) ?? [];
  const assets = useAssets(
    value?.items.flatMap(event => (isExported(event) ? event.export : [])) ??
      [],
  );
  const isImported = (item: RingExport) =>
    item.files.every(({ key }) => assets.find(item.bucketRef, key));
  const importable = chosen
    .filter(isExported)
    .filter(event => !isImported(event.export));
  const goTo = (next: string[]) => {
    setSelected(new Set());
    setCursors(next);
  };

  const columns: ColumnConfig<RingHistoryEvent>[] = [
    {
      id: 'start',
      label: 'Time',
      minWidth: 210,
      isRowHeader: true,
      cell: ({ start }) => <CellText title={formatTime(start)} />,
    },
    {
      id: 'event',
      label: 'Event',
      minWidth: 150,
      cell: event => <CellText title={describeEvent(event)} />,
    },
    ...(names
      ? [
          {
            id: 'device',
            label: 'Device',
            minWidth: 120,
            cell: (event: RingHistoryEvent) => (
              <CellText title={names.get(event.deviceId) ?? 'Ring device'} />
            ),
          },
        ]
      : []),
    {
      id: 'length',
      label: 'Length',
      minWidth: 100,
      cell: event => <CellText title={formatLength(event)} />,
    },
    ...(canSeeMedia
      ? [
          {
            id: 'snapshot',
            label: 'Snapshot',
            minWidth: 100,
            cell: (event: RingHistoryEvent) => (
              <Cell>
                <Button
                  size="small"
                  variant="secondary"
                  aria-label={`Show the snapshot from ${formatTime(
                    event.start,
                  )}`}
                  onPress={() => setOpened(event)}
                >
                  Show
                </Button>
              </Cell>
            ),
          },
        ]
      : []),
    ...(canExport
      ? [
          {
            id: 'export',
            label: 'Recording',
            minWidth: 180,
            cell: (event: RingHistoryEvent) => (
              <ExportStatus
                item={event.export}
                asset={
                  event.export?.files.length && isImported(event.export)
                    ? assets.find(
                        event.export.bucketRef,
                        event.export.files[0].key,
                      )
                    : undefined
                }
                onChange={reload}
              />
            ),
          },
        ]
      : []),
  ];

  let empty = 'Nothing was recorded since the account was linked.';
  if (value?.nextCursor) {
    empty = 'There is nothing in this part. Older events may have some.';
  } else if (cursor) {
    empty = 'There are no older events.';
  } else if (kind) {
    empty = 'There are no such events since the account was linked.';
  } else if (deviceId) {
    empty = 'This device recorded nothing since the account was linked.';
  }

  return (
    <Flex direction="column" gap="4">
      {error && <RingError error={error} title="Could not get the events" />}
      {canExport && !!value?.items.length && (
        <Flex align="center" gap="3">
          <Text color="secondary" role="status">
            {chosen.length} selected
          </Text>
          <Button
            size="small"
            variant="secondary"
            isDisabled={!chosen.length}
            onPress={() => setToExport(chosen)}
          >
            Export
          </Button>
          {canImport && (
            <Button
              size="small"
              variant="secondary"
              isDisabled={!importable.length}
              onPress={() => setToImport(importable)}
            >
              Import
            </Button>
          )}
        </Flex>
      )}
      {(value || !error) && (
        <Table
          columnConfig={columns}
          data={value?.items}
          isPending={isLoading && !value}
          isStale={isLoading && !!value}
          pagination={{ type: 'none' }}
          selection={
            canExport
              ? {
                  mode: 'multiple',
                  selected: chosen.map(({ id }) => id),
                  onSelectionChange: keys =>
                    setSelected(
                      new Set(
                        keys === 'all'
                          ? value?.items.map(({ id }) => id)
                          : [...keys].map(String),
                      ),
                    ),
                }
              : undefined
          }
          emptyState={
            <Text color="secondary" role="status">
              {empty}
            </Text>
          }
        />
      )}
      {(cursor || value?.nextCursor) && (
        <Flex gap="2" justify="end">
          <Button
            variant="secondary"
            isDisabled={!cursor}
            onPress={() => goTo(cursors.slice(0, -1))}
          >
            Newer
          </Button>
          <Button
            variant="secondary"
            // Until then, it is the next page of what was there before.
            isDisabled={isLoading || !value?.nextCursor}
            onPress={() => goTo([...cursors, value!.nextCursor!])}
          >
            Older
          </Button>
        </Flex>
      )}
      <Text variant="body-small" color="secondary">
        Ring lists an event once it is over, and has none from before the
        account was linked.
      </Text>
      {toExport && (
        <ExportDialog
          events={toExport}
          onClose={() => setToExport(undefined)}
          onAdded={() => {
            setSelected(new Set());
            reload();
          }}
          onExported={events => {
            setToExport(undefined);
            setToImport(events);
            reload();
          }}
        />
      )}
      {toImport && (
        <ImportRecordings
          events={toImport}
          isImported={(bucketRef, key) => !!assets.find(bucketRef, key)}
          onDone={() => setSelected(new Set())}
          onClose={() => {
            setToImport(undefined);
            // By then, the catalog mostly has them.
            assets.reload();
          }}
        />
      )}
      {opened && (
        <SnapshotDialog event={opened} onClose={() => setOpened(undefined)} />
      )}
    </Flex>
  );
}

/** What just happened, which Ring doesn't list yet. */
function JustHappened(props: {
  deviceId?: string;
  names?: Map<string, string>;
}) {
  const last = useJustHappened(props.deviceId);
  const name = last?.deviceId && props.names?.get(last.deviceId);
  return (
    <div role="status">
      {last && (
        <Alert
          status="info"
          icon
          title={`${last.type === 'ding' ? 'Doorbell press' : 'Motion'}${
            name ? ` at ${name}` : ''
          }, ${last.at.toLocaleTimeString()}`}
          description="It is listed below once Ring has all of its recording."
        />
      )}
    </div>
  );
}

/** The events of a device, or of all `devices`. The filters are in the URL. */
export function EventsList(
  props: { deviceId: string } | { devices: RingDevice[] },
) {
  const [params, setParams] = useAppSearchParams();
  const devices = 'devices' in props ? props.devices : undefined;
  const names =
    devices && new Map(devices.map(({ deviceId, name }) => [deviceId, name]));
  const deviceId =
    'deviceId' in props
      ? props.deviceId
      : devices?.find(device => device.deviceId === params.get('device'))
          ?.deviceId;
  const kind = (Object.keys(KINDS) as RingEventKind[]).find(
    id => id === params.get('kind'),
  );
  const set = (name: string) => (value?: string) => {
    const next = new URLSearchParams(params);
    next.delete(name);
    if (value) {
      next.set(name, value);
    }
    setParams(next, { replace: true });
  };

  return (
    <Flex direction="column" gap="4">
      <Flex gap="3" style={{ flexWrap: 'wrap' }}>
        {devices && (
          <Filter
            label="Device"
            options={devices.map(({ deviceId: id, name }) => ({
              id,
              label: name,
            }))}
            value={deviceId}
            onChange={set('device')}
          />
        )}
        <Filter
          label="Event"
          options={Object.entries(KINDS).map(([id, label]) => ({ id, label }))}
          value={kind}
          onChange={set('kind')}
        />
      </Flex>
      <JustHappened deviceId={deviceId} names={names} />
      <Events
        // Starts at the first page again.
        key={`${deviceId}/${kind}`}
        deviceId={deviceId}
        kind={kind}
        names={names}
      />
    </Flex>
  );
}
