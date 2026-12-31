/**
 * For backend modules that add the devices of a vendor to the smart home plugin and to
 * the catalog.
 *
 * @packageDocumentation
 */
export { createDeviceEntity, toDeviceEntityName } from './createDeviceEntity';
export type { DeviceEntityOptions } from './createDeviceEntity';
export { createDeviceEntityProvider } from './createDeviceEntityProvider';
export type {
  DeviceEntityProvider,
  DeviceEntityProviderOptions,
} from './createDeviceEntityProvider';
export { DeviceError } from './errors';
export { smartHomeExtensionPoint } from './extensionPoint';
export type { SmartHomeExtensionPoint } from './extensionPoint';
export { readDeviceCatalogConfig } from './readDeviceCatalogConfig';
export type { DeviceCatalogConfig } from './readDeviceCatalogConfig';
export type {
  DeviceCamera,
  DeviceLiveSession,
  DeviceProvider,
  DeviceProviderEvent,
  DeviceProviderStatus,
  DeviceReadings,
  DeviceReadingsSource,
  DeviceSnapshot,
} from './types';
