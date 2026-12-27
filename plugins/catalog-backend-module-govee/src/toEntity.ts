import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
} from '@backstage/catalog-model';
import {
  GOVEE_DEVICE_ID_ANNOTATION,
  GOVEE_LIGHT_TYPE,
  GOVEE_MODEL_ANNOTATION,
  GoveeLight,
} from '@beverts312/backstage-plugin-govee-common';

const LOCATION = 'govee:cloud';

/**
 * The entity for a light. It says what there is, not whether it is on, so
 * using the light does not change it. Its name is from the device ID, so that
 * it stays the same when the light is renamed.
 */
export function toEntity(light: GoveeLight, owner: string): Entity {
  const { deviceId, model } = light;
  const id = deviceId.toLocaleLowerCase('en-US').replace(/[^a-z0-9]/g, '');
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name: `govee-light-${id}`,
      title: light.name,
      description: `Govee ${model}`,
      annotations: {
        [ANNOTATION_LOCATION]: LOCATION,
        [ANNOTATION_ORIGIN_LOCATION]: LOCATION,
        [GOVEE_DEVICE_ID_ANNOTATION]: deviceId,
        [GOVEE_MODEL_ANNOTATION]: model,
      },
    },
    spec: { type: GOVEE_LIGHT_TYPE, owner },
  };
}
