import { Content } from '@backstage/core-components';
import { Alert, Button, Flex, Skeleton, Text } from '@backstage/ui';
import { SetPlaceStatus } from '@beverts312/backstage-plugin-places-react';
import { DeviceError } from '@beverts312/backstage-plugin-smart-home-react';
import { useMemo } from 'react';
import {
  filterDevices,
  groupDevices,
  isFiltered,
  NO_FILTERS,
  NO_PLACES,
  NO_ROOM,
  toListing,
} from '../listing';
import { useDevices } from '../useDevices';
import { usePlaces } from '../usePlaces';
import { useRoomSetter } from '../useRoomSetter';
import { useView } from '../useView';
import { DeviceGroups } from './DeviceGroups';
import { ProviderProblems } from './ProviderProblems';
import { ReadOnlyNote } from './ReadOnlyNote';
import { SetRoomDialog } from './SetRoomDialog';
import { Toolbar } from './Toolbar';

/** The devices of all vendors, to group and filter together. */
export function SmartHomePage() {
  const { devices, error, items, isLoadingStates, providers, providersError } =
    useDevices();
  const { places, ...placesStatus } = usePlaces();
  const roomSetter = useRoomSetter(placesStatus.reload);
  const { grouping, filters, setView } = useView();

  const listing = useMemo(
    () => toListing(devices ?? [], items, places ?? NO_PLACES),
    [devices, items, places],
  );
  const shown = filterDevices(listing, filters);
  const isLoading = (!devices && !error) || placesStatus.isLoading;
  const roomless = listing.filter(({ rooms }) => rooms.includes(NO_ROOM));
  // Until then, all are unknown, so it would say that none matches.
  const isWaiting =
    isLoadingStates &&
    (filters.state.length > 0 ||
      filters.needsAttention ||
      grouping === 'state') &&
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
        {placesStatus.error && (
          <Alert
            status="warning"
            icon
            role="status"
            title="Could not load in which rooms the devices are"
            description={placesStatus.error.message}
          />
        )}
        <ReadOnlyNote devices={shown} />
        {!isLoading &&
          places &&
          roomSetter.isAllowed &&
          roomless.length > 0 &&
          !(grouping === 'room' && filters.room.join() === NO_ROOM) && (
            <Flex gap="3" align="center" style={{ flexWrap: 'wrap' }}>
              <Text>
                {roomless.length === 1
                  ? '1 device is in no room.'
                  : `${roomless.length} devices are in no room.`}
              </Text>
              <Button
                size="small"
                variant="secondary"
                onPress={() =>
                  setView({
                    grouping: 'room',
                    filters: { ...NO_FILTERS, room: [NO_ROOM] },
                  })
                }
              >
                Set rooms
              </Button>
            </Flex>
          )}
        {!roomSetter.open && (
          <SetPlaceStatus state={roomSetter.placing.state} />
        )}
        <SetRoomDialog roomSetter={roomSetter} />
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
              // Without the places, all would seem to be in none.
              roomSetter={
                places && roomSetter.isAllowed ? roomSetter : undefined
              }
            />
          </>
        )}
      </Flex>
    </Content>
  );
}
