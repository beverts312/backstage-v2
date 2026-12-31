/** The ID of the smart home plugin. @public */
export const SMART_HOME_PLUGIN_ID = 'smart-home';

/** The `apiVersion` of `Device` entities. @public */
export const DEVICE_API_VERSION = 'smart-home.beverts312.io/v1alpha1';

/** The `kind` of `Device` entities. @public */
export const DEVICE_KIND = 'Device';

/**
 * What a device can be, as its `spec.type`. This is only what to call it: what it
 * can do is in its capabilities.
 *
 * @public
 */
export const DEVICE_TYPES = [
  'light',
  'light-group',
  'plug',
  'power-strip',
  'switch',
  'dimmer',
  'thermostat',
  'camera',
  'doorbell',
  'sensor',
  'floodlight',
  'bridge',
  'recorder',
  'accessory',
] as const;

/** @public */
export type DeviceType = (typeof DEVICE_TYPES)[number];

/** Everything that a device can do, in the order to show it. @public */
export const DEVICE_CAPABILITIES = [
  'light',
  'switch',
  'thermostat',
  'sensor',
  'camera',
] as const;

/** @public */
export type DeviceCapability = (typeof DEVICE_CAPABILITIES)[number];
