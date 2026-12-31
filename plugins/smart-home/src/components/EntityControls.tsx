import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { entityPresentationSnapshot } from '@backstage/plugin-catalog-react';
import { Alert } from '@backstage/ui';
import { getDeviceSpec } from '@beverts312/backstage-plugin-smart-home-common';
import { DeviceControls } from '@beverts312/backstage-plugin-smart-home-react';

/** The controls of a device by its entity, or what is wrong with that. */
export function EntityControls({ entity }: { entity: Entity }) {
  const spec = getDeviceSpec(entity);
  if (!spec) {
    return null;
  }
  if (!spec.success) {
    return (
      <Alert
        status="warning"
        icon
        role="status"
        title="This device isn't valid"
        description={spec.errors.join('; ')}
      />
    );
  }
  return (
    <DeviceControls
      entityRef={stringifyEntityRef(entity)}
      name={entityPresentationSnapshot(entity).primaryTitle}
      spec={spec.data}
    />
  );
}
