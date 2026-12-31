import { useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Text } from '@backstage/ui';
import { EntityControls } from './EntityControls';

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
        <EntityControls entity={entity} />
      </CardBody>
    </Card>
  );
}
