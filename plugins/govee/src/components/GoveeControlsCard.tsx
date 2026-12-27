import { useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Text } from '@backstage/ui';
import {
  getGoveeDeviceId,
  isGoveeLight,
} from '@beverts312/backstage-plugin-govee-common';
import { GoveeControls } from './GoveeControls';

/**
 * Entity page card with the controls of a Govee light. Renders nothing for
 * other entities.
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
        <GoveeControls key={deviceId} deviceId={deviceId} />
      </CardBody>
    </Card>
  );
}
