import { DeviceDescription } from '@beverts312/backstage-plugin-smart-home-common';
import { GoveeLight } from './types';

/** The `spec.provider` of the entities of Govee lights. @public */
export const GOVEE_PROVIDER_ID = 'govee';

/**
 * What the smart home plugin and the catalog are told of a light.
 *
 * @public
 */
export function toGoveeDevice(light: GoveeLight): DeviceDescription {
  const { capabilities, deviceId, model, name } = light;
  return {
    deviceId,
    name,
    type: 'light',
    model,
    capabilities: { light: capabilities },
  };
}
