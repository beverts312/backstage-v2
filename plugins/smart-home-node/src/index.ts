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
export { readDeviceCatalogConfig } from './readDeviceCatalogConfig';
export type { DeviceCatalogConfig } from './readDeviceCatalogConfig';
