/**
 * Common types and helpers for the Ubiquiti UniFi plugin.
 *
 * @packageDocumentation
 */
export {
  UBIQUITI_CLIENT_MAC_ANNOTATION,
  UBIQUITI_CONSOLE_ANNOTATION,
  UBIQUITI_DEVICE_MAC_ANNOTATION,
  UBIQUITI_PLUGIN_ID,
  UBIQUITI_SITE_ANNOTATION,
  UBIQUITI_SITE_REFERENCE_ANNOTATION,
} from './constants';
export {
  getAnnotatedUbiquitiSite,
  getUbiquitiDeviceEntityName,
  getUbiquitiSiteEntityName,
  getUbiquitiSiteEntityRef,
} from './entity';
export { getUbiquitiDeviceType } from './deviceType';
export { normalizeMacAddress } from './macAddress';
export {
  ubiquitiClientImportPermission,
  ubiquitiClientReadPermission,
  ubiquitiEntityAssociatePermission,
  ubiquitiPermissions,
} from './permissions';
export type {
  UbiquitiClient,
  UbiquitiClientType,
  UbiquitiDevice,
  UbiquitiDeviceType,
  UbiquitiSite,
  UbiquitiSiteRef,
} from './types';
