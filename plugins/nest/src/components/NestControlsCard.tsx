import { useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Text } from '@backstage/ui';
import {
  getNestDeviceId,
  isNestThermostat,
} from '@beverts312/backstage-plugin-nest-common';
import { NestControls } from './NestControls';

/**
 * Entity page card with the readings and controls of a Nest thermostat. Renders
 * nothing for other entities.
 *
 * @public
 */
export function NestControlsCard() {
  const { entity } = useEntity();
  const deviceId = getNestDeviceId(entity);
  if (!deviceId || !isNestThermostat(entity)) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Thermostat
        </Text>
      </CardHeader>
      <CardBody>
        <NestControls key={deviceId} deviceId={deviceId} />
      </CardBody>
    </Card>
  );
}
