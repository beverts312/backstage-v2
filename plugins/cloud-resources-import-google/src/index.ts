/**
 * Google Cloud provider for the cloud resources importer.
 *
 * @packageDocumentation
 */

export {
  CLOUD_ASSET_API,
  GoogleApiError,
  RESOURCE_MANAGER_API,
} from './client';
export type { GoogleAuthHeaders } from './client';
export { GOOGLE_MAPPINGS } from './mappings';
export { createGoogleProvider, googleSourceSchema } from './provider';
export type { GoogleProviderOptions } from './provider';
