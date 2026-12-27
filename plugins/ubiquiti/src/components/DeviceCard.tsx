import { Entity } from '@backstage/catalog-model';
import { EntityRefLink, useEntity } from '@backstage/plugin-catalog-react';
import {
  getUbiquitiSiteEntityRef,
  getUbiquitiSiteOf,
  isUbiquitiDevice,
  UBIQUITI_DEVICE_MAC_ANNOTATION,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { useDeviceStatuses } from '../useDeviceStatuses';
import { DeviceState, InfoCard, loading, Rows, StatusError } from './parts';

function Device(props: { entity: Entity; site: UbiquitiSiteRef }) {
  const { entity, site } = props;
  const statuses = useDeviceStatuses(site);
  const { devices, error } = statuses;
  const macAddress =
    entity.metadata.annotations![UBIQUITI_DEVICE_MAC_ANNOTATION];
  const device = devices?.get(macAddress);
  const isLoading = !devices && !error;
  return (
    <InfoCard title="UniFi device">
      {error && <StatusError error={error} />}
      <Rows
        rows={[
          [
            'Status',
            error ? undefined : (
              <DeviceState statuses={statuses} macAddress={macAddress} />
            ),
          ],
          ['Model', device?.model ?? entity.metadata.description],
          ['Firmware', isLoading ? loading : device?.firmwareVersion],
          ['IP address', isLoading ? loading : device?.ipAddress],
          ['MAC address', macAddress],
          [
            'Site',
            <EntityRefLink entityRef={getUbiquitiSiteEntityRef(site)} />,
          ],
        ]}
      />
    </InfoCard>
  );
}

/**
 * Entity page card with the live status of a UniFi router, switch or access
 * point. Renders nothing for other entities.
 *
 * @public
 */
export function UbiquitiDeviceCard() {
  const { entity } = useEntity();
  const site = getUbiquitiSiteOf(entity);
  return site && isUbiquitiDevice(entity) ? (
    <Device entity={entity} site={site} />
  ) : null;
}
