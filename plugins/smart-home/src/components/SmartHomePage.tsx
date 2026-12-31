import { Content } from '@backstage/core-components';
import { Alert, Flex, Skeleton, Text } from '@backstage/ui';
import { DeviceError } from '@beverts312/backstage-plugin-smart-home-react';
import { useMemo } from 'react';
import { filterDevices, groupDevices, isFiltered, toListing } from '../listing';
import { useDevices } from '../useDevices';
import { usePlaces } from '../usePlaces';
import { useView } from '../useView';
import { DeviceGroups } from './DeviceGroups';
import { ProviderProblems } from './ProviderProblems';
import { ReadOnlyNote } from './ReadOnlyNote';
import { Toolbar } from './Toolbar';

/** The devices of all vendors, to group and filter together. */
export function SmartHomePage() {
  const { devices, error, items, isLoadingStates, providers, providersError } =
    useDevices();
  const places = usePlaces();
  const { grouping, filters, setView } = useView();

  const { placesOf } = places;
  const listing = useMemo(
    () => toListing(devices ?? [], items, placesOf ?? new Map()),
    [devices, items, placesOf],
  );
  const shown = filterDevices(listing, filters);
  const isLoading = (!devices && !error) || places.isLoading;
  // Until then, all are unknown, so it would say that none matches.
  const isWaiting =
    isLoadingStates &&
    (filters.state.length > 0 || grouping === 'state') &&
    items.size === 0;

  return (
    <Content>
      <Flex direction="column" gap="6">
        {!isLoading && listing.length > 0 && (
          <Toolbar
            devices={listing}
            grouping={grouping}
            filters={filters}
            onChange={setView}
          />
        )}
        {error && (
          <DeviceError error={error} title="Could not load the devices" />
        )}
        {providersError && (
          <DeviceError
            error={providersError}
            title="Could not check the connections to vendors"
          />
        )}
        <ProviderProblems providers={providers ?? []} />
        {places.error && (
          <Alert
            status="warning"
            icon
            role="status"
            title="Could not load in which rooms the devices are"
            description={places.error.message}
          />
        )}
        <ReadOnlyNote devices={shown} />
        {(isLoading || isWaiting) && (
          <div role="status" aria-label="Loading">
            <Skeleton height={160} />
          </div>
        )}
        {devices?.length === 0 && (
          <Text color="secondary">
            There are no smart home devices in the catalog.
          </Text>
        )}
        {!isLoading && !isWaiting && (
          <>
            {isFiltered(filters) && listing.length > 0 && (
              <Text color="secondary" role="status">
                {shown.length
                  ? `${shown.length} of ${listing.length} devices`
                  : 'No device matches.'}
              </Text>
            )}
            <DeviceGroups
              groups={groupDevices(shown, grouping)}
              grouping={grouping}
            />
          </>
        )}
      </Flex>
    </Content>
  );
}
