import {
  Entity,
  parseEntityRef,
  RELATION_DEPENDENCY_OF,
} from '@backstage/catalog-model';
import { EntityRefLink, useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';
import {
  BLUETOOTH_MAC_ANNOTATION,
  DEVICE_KIND,
  DeviceType,
  getDeviceSpec,
} from '@beverts312/backstage-plugin-smart-home-common';
import { useId } from 'react';
import { EntityControls } from './EntityControls';

/** Others are connected through these, and not only related to them like to a group. */
const HUBS: DeviceType[] = ['bridge', 'recorder'];

/** What identifies the device, also when its state can't be loaded. */
function Identifiers({ entity }: { entity: Entity }) {
  const spec = getDeviceSpec(entity);
  if (!spec?.success) {
    return null;
  }
  const rows = [
    ['Model', spec.data.model],
    ['Bluetooth MAC', entity.metadata.annotations?.[BLUETOOTH_MAC_ANNOTATION]],
    ['Device ID', spec.data.deviceId],
  ].filter(([, value]) => value);
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: 'var(--bui-space-2) var(--bui-space-4)',
        margin: 0,
      }}
    >
      {rows.map(([label, value]) => (
        <div key={label} style={{ display: 'contents' }}>
          <dt>
            <Text variant="body-small" color="secondary">
              {label}
            </Text>
          </dt>
          <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>
            <Text variant="body-small">{value}</Text>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** What is connected through a bridge or recorder, from the catalog. */
function ConnectedDevices({ entity }: { entity: Entity }) {
  const id = useId();
  const spec = getDeviceSpec(entity);
  if (!spec?.success || !HUBS.includes(spec.data.type)) {
    return null;
  }
  const refs = (entity.relations ?? [])
    .filter(
      ({ targetRef, type }) =>
        type === RELATION_DEPENDENCY_OF &&
        parseEntityRef(targetRef).kind.toLocaleLowerCase('en-US') ===
          DEVICE_KIND.toLocaleLowerCase('en-US'),
    )
    .map(({ targetRef }) => targetRef);
  if (!refs.length) {
    return null;
  }
  return (
    <Flex direction="column" gap="2">
      <Text id={id} weight="bold">
        Its devices
      </Text>
      <ul aria-labelledby={id} style={{ margin: 0, paddingInlineStart: 20 }}>
        {refs.map(ref => (
          <li key={ref}>
            <EntityRefLink entityRef={ref} hideIcon />
          </li>
        ))}
      </ul>
    </Flex>
  );
}

/** Entity page card with the state and controls of a device. */
export function DeviceControlsCard() {
  const { entity } = useEntity();
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Controls
        </Text>
      </CardHeader>
      <CardBody>
        <Flex direction="column" gap="4">
          <EntityControls entity={entity} />
          <ConnectedDevices entity={entity} />
          <Identifiers entity={entity} />
        </Flex>
      </CardBody>
    </Card>
  );
}
