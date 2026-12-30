import { Entity } from '@backstage/catalog-model';
import { EntityRefLink, useEntity } from '@backstage/plugin-catalog-react';
import {
  Cell,
  Column,
  Flex,
  Row,
  TableBody,
  TableHeader,
  TableRoot,
  Text,
} from '@backstage/ui';
import {
  getUbiquitiSiteOf,
  isUbiquitiSite,
  UBIQUITI_DEVICE_MAC_ANNOTATION,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { DeviceStatuses, useDeviceStatuses } from '../useDeviceStatuses';
import { useSiteMembers } from '../useSiteMembers';
import {
  CatalogError,
  DEVICE_TYPES,
  DeviceState,
  loading,
  StatusError,
  typeOf,
} from './parts';

const COLUMNS = [
  { id: 'name', label: 'Device' },
  { id: 'type', label: 'Type' },
  { id: 'status', label: 'Status' },
  { id: 'address', label: 'Address' },
  { id: 'firmware', label: 'Firmware' },
];

function DevicesTable(props: { devices: Entity[]; statuses: DeviceStatuses }) {
  const { devices, statuses } = props;
  const isLoading = !statuses.devices && !statuses.error;
  return (
    <div style={{ overflowX: 'auto' }}>
      {/* Scrolls sideways on a phone. */}
      <TableRoot style={{ minWidth: 640 }} aria-label="Devices">
        <TableHeader columns={COLUMNS}>
          {({ id, label }) => (
            <Column id={id} isRowHeader={id === 'name'}>
              {label}
            </Column>
          )}
        </TableHeader>
        <TableBody>
          {devices.map(device => {
            const { name, title, description, annotations } = device.metadata;
            const macAddress = annotations![UBIQUITI_DEVICE_MAC_ANNOTATION];
            const status = statuses.devices?.get(macAddress);
            return (
              <Row key={name} id={name} textValue={title ?? name}>
                <Cell>
                  <EntityRefLink entityRef={device} hideIcon />
                  <Text as="p" variant="body-small" color="secondary">
                    {status?.model ?? description}
                  </Text>
                </Cell>
                <Cell>
                  <Text>{DEVICE_TYPES[typeOf(device)]?.[0]}</Text>
                </Cell>
                <Cell>
                  <DeviceState statuses={statuses} macAddress={macAddress} />
                </Cell>
                <Cell>
                  {isLoading ? (
                    loading
                  ) : (
                    <Text as="p">{status?.ipAddress}</Text>
                  )}
                  <Text as="p" variant="body-small" color="secondary">
                    {macAddress}
                  </Text>
                </Cell>
                <Cell>
                  {isLoading ? loading : <Text>{status?.firmwareVersion}</Text>}
                </Cell>
              </Row>
            );
          })}
        </TableBody>
      </TableRoot>
    </div>
  );
}

function Devices(props: { entity: Entity; site: UbiquitiSiteRef }) {
  const statuses = useDeviceStatuses(props.site);
  const { value: members, error } = useSiteMembers(props.entity);
  const devices = members?.devices;
  let title = 'Devices';
  if (devices) {
    title = `${devices.length} ${devices.length === 1 ? 'device' : 'devices'}`;
  }
  return (
    <Flex direction="column" gap="4">
      <Text as="h2" variant="title-x-small">
        {title}
      </Text>
      {statuses.error && <StatusError error={statuses.error} />}
      {error && <CatalogError error={error} />}
      {!devices && !error && loading}
      {devices?.length === 0 && (
        <Text color="secondary">
          This site has no routers, switches or access points.
        </Text>
      )}
      {devices && devices.length > 0 && (
        <DevicesTable devices={devices} statuses={statuses} />
      )}
    </Flex>
  );
}

/**
 * Entity page content with the routers, switches and access points of a UniFi
 * site, with their live status, addresses and firmware. Renders nothing for
 * other entities.
 *
 * @public
 */
export function UbiquitiDevicesContent() {
  const { entity } = useEntity();
  const site = getUbiquitiSiteOf(entity);
  return site && isUbiquitiSite(entity) ? (
    <Devices entity={entity} site={site} />
  ) : null;
}
