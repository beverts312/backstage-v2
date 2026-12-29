import { stringifyEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Text } from '@backstage/ui';
import { isKasaDevice } from '@beverts312/backstage-plugin-kasa-common';
import { KasaControls } from './KasaControls';

/**
 * Entity page card with the controls and health of a Kasa device. Renders
 * nothing for other entities.
 *
 * @public
 */
export function KasaControlsCard() {
  const { entity } = useEntity();
  if (!isKasaDevice(entity)) {
    return null;
  }
  const entityRef = stringifyEntityRef(entity);
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Controls
        </Text>
      </CardHeader>
      <CardBody>
        <KasaControls key={entityRef} entityRef={entityRef} />
      </CardBody>
    </Card>
  );
}
