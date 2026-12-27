/**
 * Common types and helpers for the Ubiquiti UniFi plugin.
 *
 * @packageDocumentation
 */
export {
  UBIQUITI_CLIENT_MAC_ANNOTATION,
  UBIQUITI_PLUGIN_ID,
  UBIQUITI_SITE_ANNOTATION,
} from './constants';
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
