import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';
import { DeviceControls } from '@beverts312/backstage-plugin-smart-home-react';
import { CSSProperties, ReactNode, useId } from 'react';
import {
  DeviceGroup,
  Grouping,
  isFallback,
  ListedDevice,
  NO_ROOM,
} from '../listing';
import { RoomSetter } from '../useRoomSetter';
import { NoRoomToolbar, SetRoom } from './NoRoom';

const GRID: CSSProperties = {
  display: 'grid',
  // One column on a phone.
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
  gap: 'var(--bui-space-4)',
  alignItems: 'start',
};

function Tile(props: {
  device: ListedDevice;
  grouping: Grouping;
  /** Below the controls. */
  children?: ReactNode;
}) {
  const { device, grouping, children } = props;
  const { entityRef, item, name, spec } = device;
  // The heading of the group already says one of them.
  const details = [
    ...(grouping === 'room' ? [] : device.rooms),
    ...(grouping === 'vendor' ? [] : [device.vendor]),
  ].filter(value => !isFallback(value));
  return (
    <Card role="group" aria-label={name}>
      <CardHeader>
        <Text
          as={grouping === 'none' ? 'h2' : 'h3'}
          variant="body-medium"
          weight="bold"
        >
          <EntityRefLink entityRef={entityRef} title={name} hideIcon />
        </Text>
        {details.length > 0 && (
          <Text variant="body-small" color="secondary">
            {details.join(' · ')}
          </Text>
        )}
      </CardHeader>
      <CardBody>
        <DeviceControls
          entityRef={entityRef}
          name={name}
          spec={spec}
          // Without a state, wait for the reason.
          initial={item?.state && item}
          variant="compact"
        />
        {children}
      </CardBody>
    </Card>
  );
}

function Group(props: {
  group: DeviceGroup;
  grouping: Grouping;
  roomSetter?: RoomSetter;
}) {
  const { group, grouping } = props;
  const id = useId();
  const roomSetter =
    grouping === 'room' && group.title === NO_ROOM
      ? props.roomSetter
      : undefined;
  const tiles = (
    <div style={GRID}>
      {group.devices.map(device => (
        <Tile key={device.entityRef} device={device} grouping={grouping}>
          {roomSetter && <SetRoom device={device} roomSetter={roomSetter} />}
        </Tile>
      ))}
    </div>
  );
  if (grouping === 'none') {
    return tiles;
  }
  return (
    <section aria-labelledby={id}>
      <Flex direction="column" gap="4">
        <Text as="h2" variant="title-small" id={id}>
          {group.title}
        </Text>
        {roomSetter && (
          <NoRoomToolbar devices={group.devices} roomSetter={roomSetter} />
        )}
        {tiles}
      </Flex>
    </section>
  );
}

export function DeviceGroups(props: {
  groups: DeviceGroup[];
  grouping: Grouping;
  /** To put devices that are in no room in one, if the user may. */
  roomSetter?: RoomSetter;
}) {
  return (
    <>
      {props.groups.map(group => (
        <Group
          key={group.title}
          group={group}
          grouping={props.grouping}
          roomSetter={props.roomSetter}
        />
      ))}
    </>
  );
}
