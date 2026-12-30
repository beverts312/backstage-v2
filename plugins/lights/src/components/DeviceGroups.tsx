import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';
import { CSSProperties, useId } from 'react';
import { DeviceGroup, Grouping, ListedDevice, NO_ROOM } from '../listing';

const GRID: CSSProperties = {
  display: 'grid',
  // One column on a phone.
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
  gap: 'var(--bui-space-4)',
  alignItems: 'start',
};

function Tile(props: { device: ListedDevice; grouping: Grouping }) {
  const { device, grouping } = props;
  const { name, entityRef, controls } = device;
  // The heading of the group already says one of them.
  const details = [
    ...(grouping === 'room'
      ? []
      : device.rooms.filter(room => room !== NO_ROOM)),
    ...(grouping === 'brand' ? [] : [device.brand]),
  ];
  return (
    <Card role="group" aria-label={name}>
      <CardHeader>
        <Text
          as={grouping === 'none' ? 'h2' : 'h3'}
          variant="body-medium"
          weight="bold"
        >
          {entityRef ? (
            <EntityRefLink entityRef={entityRef} title={name} hideIcon />
          ) : (
            name
          )}
        </Text>
        {details.length > 0 && (
          <Text variant="body-small" color="secondary">
            {details.join(' · ')}
          </Text>
        )}
      </CardHeader>
      <CardBody>{controls}</CardBody>
    </Card>
  );
}

function Group(props: { group: DeviceGroup; grouping: Grouping }) {
  const { group, grouping } = props;
  const id = useId();
  const tiles = (
    <div style={GRID}>
      {group.devices.map(device => (
        <Tile key={device.key} device={device} grouping={grouping} />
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
        {tiles}
      </Flex>
    </section>
  );
}

export function DeviceGroups(props: {
  groups: DeviceGroup[];
  grouping: Grouping;
}) {
  return (
    <>
      {props.groups.map(group => (
        <Group key={group.title} group={group} grouping={props.grouping} />
      ))}
    </>
  );
}
