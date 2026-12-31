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

/** The live status of a router, switch or access point. */
export function DeviceStatus(props: {
  site: UbiquitiSiteRef;
  macAddress: string;
  /** Shown until it is known, and if it can't be. */
  model?: string;
}) {
  const { site, macAddress, model } = props;
  const statuses = useDeviceStatuses(site);
  const { devices, error } = statuses;
  const device = devices?.get(macAddress);
  const isLoading = !devices && !error;
  return (
    <div>
      {error && <StatusError error={error} />}
      <Rows
        rows={[
          [
            'Status',
            error ? undefined : (
              <DeviceState statuses={statuses} macAddress={macAddress} />
            ),
          ],
          ['Model', device?.model ?? model],
          ['Firmware', isLoading ? loading : device?.firmwareVersion],
          ['IP address', isLoading ? loading : device?.ipAddress],
          ['MAC address', macAddress],
          [
            'Site',
            <EntityRefLink entityRef={getUbiquitiSiteEntityRef(site)} />,
          ],
        ]}
      />
    </div>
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
    <InfoCard title="UniFi device">
      <DeviceStatus
        site={site}
        macAddress={
          entity.metadata.annotations![UBIQUITI_DEVICE_MAC_ANNOTATION]
        }
        model={entity.metadata.description}
      />
    </InfoCard>
  ) : null;
}
