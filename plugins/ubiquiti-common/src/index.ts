/**
 * Common types and helpers for the Ubiquiti UniFi plugin.
 *
 * The API client is generated from the OpenAPI spec in
 * `@beverts312/backstage-plugin-ubiquiti-backend`; run `yarn generate` in that
 * package after changing it.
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
  getUbiquitiSiteOf,
  isUbiquitiDevice,
  isUbiquitiSite,
  getUbiquitiDeviceEntityName,
  getUbiquitiSiteEntityName,
  getUbiquitiSiteEntityRef,
} from './entity';
export { getUbiquitiDeviceType } from './deviceType';
export { isRandomizedMacAddress, normalizeMacAddress } from './macAddress';
export {
  ubiquitiClientImportDirectPermission,
  ubiquitiClientImportPermission,
  ubiquitiClientReadPermission,
  ubiquitiDeviceReadPermission,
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
export { DefaultApiClient } from './schema/openapi';
export type {
  UbiquitiAssociatedEntity,
  UbiquitiAssociationChange,
  UbiquitiAssociationFile,
  UbiquitiAssociationPreview,
  UbiquitiAssociationProblem,
  UbiquitiAssociationRequest,
  UbiquitiAssociationResult,
  UbiquitiClientCatalogStatus,
  UbiquitiClientImport,
  UbiquitiConnectedClient,
  UbiquitiConnectedClientList,
  UbiquitiDeviceList,
  UbiquitiDeviceStatus,
  UbiquitiImportFile,
  UbiquitiImportPreview,
  UbiquitiImportProblem,
  UbiquitiImportRequest,
  UbiquitiImportResult,
} from './schema/openapi';
