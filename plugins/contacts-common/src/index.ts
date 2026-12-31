/**
 * Details and relationships of people in the catalog, and their validation, for
 * the contacts plugin.
 *
 * @packageDocumentation
 */

export * from './birthday';
export * from './constants';
export * from './contactInput';
export * from './entity';
export * from './permissions';
export * from './profileSearch';
export * from './types';
export { DefaultApiClient } from './schema/openapi';
export type {
  Contact,
  ContactChange,
  ProfileSearch,
  ProfileSearchResult,
  ProfileSearchStatus,
} from './schema/openapi';
