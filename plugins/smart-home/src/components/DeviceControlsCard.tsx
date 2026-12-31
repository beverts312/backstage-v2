import { Entity } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';
import {
  BLUETOOTH_MAC_ANNOTATION,
  getDeviceSpec,
} from '@beverts312/backstage-plugin-smart-home-common';
import { EntityControls } from './EntityControls';

/** What identifies the device, also when its state can't be loaded. */
function Identifiers({ entity }: { entity: Entity }) {
  const spec = getDeviceSpec(entity);
  if (!spec?.success) {
    return null;
  }
  const rows = [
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
          <Identifiers entity={entity} />
        </Flex>
      </CardBody>
    </Card>
  );
}
