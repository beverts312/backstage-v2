/**
 * Catalog backend module that provides entities from YAML files in Google
 * Cloud Storage buckets.
 *
 * @packageDocumentation
 */

export { catalogModuleGcs as default } from './module';
export { GcsEntityProvider } from './GcsEntityProvider';
export type { AllowedEntity, GcsProviderConfig } from './config';
