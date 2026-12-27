import { useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Text } from '@backstage/ui';
import {
  getHueTarget,
  isHueControllable,
} from '@beverts312/backstage-plugin-hue-common';
import { HueControls } from './HueControls';

/**
 * Entity page card with the controls of a Hue light, room or zone. Renders
 * nothing for other entities.
 *
 * @public
 */
export function HueControlsCard() {
  const { entity } = useEntity();
  const target = getHueTarget(entity);
  if (!target || !isHueControllable(entity)) {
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
        <HueControls
          key={`${target.bridge}/${target.resourceId}`}
          target={target}
        />
      </CardBody>
    </Card>
  );
}
