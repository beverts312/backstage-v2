import { Content } from '@backstage/core-components';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Card,
  CardBody,
  CardHeader,
  Flex,
  SearchField,
  Skeleton,
  Text,
  ToggleButton,
  ToggleButtonGroup,
} from '@backstage/ui';
import {
  KASA_DEVICE_ANNOTATION,
  KasaDevice,
  kasaStateControlPermission,
} from '@beverts312/backstage-plugin-kasa-common';
import { LightLoadError } from '@beverts312/backstage-plugin-lights-react';
import { CSSProperties, useMemo, useState } from 'react';
import { useKasaDevices } from '../../useKasaDevices';
import { KasaControls } from '../KasaControls';
import { isWeakSignal } from '../KasaHealth';
import { KASA_TEXTS } from '../texts';

const GRID: CSSProperties = {
  display: 'grid',
  // One column on a phone.
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
  gap: 'var(--bui-space-4)',
  alignItems: 'start',
};

const FILTERS: Array<{
  id: string;
  label: string;
  matches: (device: KasaDevice) => boolean;
}> = [
  { id: 'all', label: 'All', matches: () => true },
  {
    id: 'on',
    label: 'On',
    // What an offline device is now isn't known.
    matches: ({ on, reachable }) => reachable && Boolean(on),
  },
  { id: 'offline', label: 'Offline', matches: ({ reachable }) => !reachable },
  {
    id: 'weak',
    label: 'Weak signal',
    matches: ({ reachable, signalDbm }) => reachable && isWeakSignal(signalDbm),
  },
];

function Tile({ device }: { device: KasaDevice }) {
  const { entityRef, name } = device;
  return (
    <Card role="group" aria-label={name}>
      <CardHeader>
        <Text as="h2" variant="body-medium" weight="bold">
          <EntityRefLink entityRef={entityRef} title={name} hideIcon />
        </Text>
      </CardHeader>
      <CardBody>
        <KasaControls
          entityRef={entityRef}
          initial={device}
          variant="compact"
        />
      </CardBody>
    </Card>
  );
}

function Devices() {
  const [search, setSearch] = useState('');
  const [filterId, setFilterId] = useState('all');
  const { devices, error } = useKasaDevices();
  const permission = usePermission({ permission: kasaStateControlPermission });
  const found = useMemo(() => {
    const text = search.trim().toLocaleLowerCase();
    return (devices ?? [])
      .filter(({ name, outlets = [] }) =>
        [name, ...outlets.map(outlet => outlet.name)].some(value =>
          value.toLocaleLowerCase().includes(text),
        ),
      )
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      );
  }, [devices, search]);

  if (!devices) {
    return error ? (
      <LightLoadError error={error} texts={KASA_TEXTS} />
    ) : (
      <div role="status" aria-label="Loading">
        <Skeleton height={160} />
      </div>
    );
  }
  if (!devices.length) {
    return (
      <Flex direction="column" gap="4">
        {error && <LightLoadError error={error} texts={KASA_TEXTS} />}
        <Text color="secondary" role="status">
          There are no Kasa devices in the catalog. An entity is one if it has
          its MAC address, and the annotation{' '}
          <code>{KASA_DEVICE_ANNOTATION}: 'true'</code>. A new one shows within
          a minute.
        </Text>
      </Flex>
    );
  }

  const { matches } = FILTERS.find(({ id }) => id === filterId)!;
  const shown = found.filter(matches);
  return (
    <Flex direction="column" gap="6">
      {error && <LightLoadError error={error} texts={KASA_TEXTS} />}
      {!permission.loading && !permission.allowed && (
        <Text color="secondary">
          You can see the devices, but not control them.
        </Text>
      )}
      <Flex gap="4" align="center" style={{ flexWrap: 'wrap' }}>
        <SearchField
          aria-label="Search by name"
          placeholder="Search by name"
          value={search}
          onChange={setSearch}
          style={{ flex: '1 1 240px', maxWidth: 400 }}
        />
        <ToggleButtonGroup
          aria-label="Show"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[filterId]}
          onSelectionChange={keys => {
            const [id] = keys;
            if (id) {
              setFilterId(String(id));
            }
          }}
        >
          {FILTERS.map(({ id, label, matches: isMatch }) => (
            <ToggleButton key={id} id={id}>
              {`${label} (${found.filter(isMatch).length})`}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Flex>
      {shown.length > 0 ? (
        <div style={GRID}>
          {shown.map(device => (
            <Tile key={device.entityRef} device={device} />
          ))}
        </div>
      ) : (
        <Text color="secondary" role="status">
          No device matches.
        </Text>
      )}
    </Flex>
  );
}

/**
 * All Kasa devices, with their controls.
 *
 * @public
 */
export function KasaPage() {
  return (
    <Content>
      <Devices />
    </Content>
  );
}
