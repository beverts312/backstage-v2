import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { Flex, Link, Skeleton, Text } from '@backstage/ui';
import { useCallback } from 'react';
import { ringApiRef } from '../api';
import { smartHomeRouteRef } from '../routes';
import { useRingData } from '../useRingData';
import { useRingLink } from '../useRingLink';
import { AccountPage } from './AccountPage';
import { EventsList } from './EventsList';
import { ExportsList } from './ExportsList';
import { useCanExport } from '../useCanExport';
import { RingError } from './RingError';

function EventsAndExports() {
  const api = useApi(ringApiRef);
  const smartHome = useRouteRef(smartHomeRouteRef)?.();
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
      {error && <RingError error={error} title="Could not update this" />}
      {!devices.length && (
        <Text color="secondary" role="status">
          There are no doorbells or cameras. Ring leaves out those that you
          didn't share with the app, and those with end-to-end encryption.
        </Text>
      )}
      {devices.length > 0 && (
        <Flex direction="column" gap="3">
          <Text as="h2" variant="title-x-small">
            Events
          </Text>
          {smartHome && (
            <Text color="secondary">
              Live video, and whether devices are online, are on the{' '}
              <Link href={`${smartHome}?vendor=Ring`}>smart home page</Link>.
            </Text>
          )}
          <EventsList devices={devices} />
        </Flex>
      )}
      {canExport && <ExportsList devices={devices} />}
    </>
  );
}

/** The events and exports of the account, and the account itself. */
export function HomePage() {
  const { link } = useRingLink();
  if (link?.status !== 'linked') {
    // Says what to do.
    return <AccountPage />;
  }
  return (
    <Flex direction="column" gap="8">
      <EventsAndExports />
      <Flex direction="column" gap="3">
        <Text as="h2" variant="title-x-small">
          Account
        </Text>
        <AccountPage />
      </Flex>
    </Flex>
  );
}
