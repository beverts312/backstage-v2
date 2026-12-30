import { useApi } from '@backstage/frontend-plugin-api';
import { Flex, Skeleton, Text } from '@backstage/ui';
import { useCallback } from 'react';
import { ringApiRef } from '../api';
import { useRingData } from '../useRingData';
import { useRingLink } from '../useRingLink';
import { AccountPage } from './AccountPage';
import { DevicesList } from './DevicesList';
import { EventsList } from './EventsList';
import { ExportsList } from './ExportsList';
import { useCanExport } from '../useCanExport';
import { RingError } from './RingError';

function DevicesAndEvents() {
  const api = useApi(ringApiRef);
  const canExport = useCanExport();
  const load = useCallback(() => api.listDevices(), [api]);
  const { value: devices, error } = useRingData(load);
  if (!devices) {
    return error ? (
      <RingError error={error} title="Could not get the devices" />
    ) : (
      <div role="status" aria-label="Loading">
        <Skeleton height={200} />
      </div>
    );
  }
  return (
    <>
      <Flex direction="column" gap="3">
        <Text as="h2" variant="title-x-small">
          Devices
        </Text>
        {error && <RingError error={error} title="Could not update this" />}
        <DevicesList devices={devices} />
      </Flex>
      {devices.length > 0 && (
        <Flex direction="column" gap="3">
          <Text as="h2" variant="title-x-small">
            Events
          </Text>
          <EventsList devices={devices} />
        </Flex>
      )}
      {canExport && <ExportsList devices={devices} />}
    </>
  );
}

/** The devices and events of the account, and the account itself. */
export function HomePage() {
  const { link } = useRingLink();
  if (link?.status !== 'linked') {
    // Says what to do.
    return <AccountPage />;
  }
  return (
    <Flex direction="column" gap="8">
      <DevicesAndEvents />
      <Flex direction="column" gap="3">
        <Text as="h2" variant="title-x-small">
          Account
        </Text>
        <AccountPage />
      </Flex>
    </Flex>
  );
}
