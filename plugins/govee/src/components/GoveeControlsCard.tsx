import { useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';
import {
  getGoveeBluetoothMac,
  getGoveeDeviceId,
  isGoveeLight,
} from '@beverts312/backstage-plugin-govee-common';
import { GoveeControls } from './GoveeControls';

/** What identifies the light, also when its state can't be loaded. */
function Addresses({ deviceId }: { deviceId: string }) {
  const rows = [
    ['Bluetooth MAC', getGoveeBluetoothMac(deviceId)],
    ['Device ID', deviceId],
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

/**
 * Entity page card with the controls and the addresses of a Govee light. Renders
 * nothing for other entities.
 *
 * @public
 */
export function GoveeControlsCard() {
  const { entity } = useEntity();
  const deviceId = getGoveeDeviceId(entity);
  if (!deviceId || !isGoveeLight(entity)) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Controls
        </Text>
      </CardHeader>
      <CardBody>
        <Flex direction="column" gap="4">
          <GoveeControls key={deviceId} deviceId={deviceId} />
          <Addresses deviceId={deviceId} />
        </Flex>
      </CardBody>
    </Card>
  );
}
