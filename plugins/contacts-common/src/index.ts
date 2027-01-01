/**
 * Details and relationships of people in the catalog, and their validation, for
 * the people plugin.
 *
 * @packageDocumentation
 */

export * from './birthday';
export * from './constants';
export * from './merge';
export * from './personInput';
export * from './entity';
export * from './permissions';
export * from './profileSearch';
export {
  combineRelationships,
  hasEnded,
  isSameCompany,
  joinLabels,
} from './relationship';
export * from './types';
export { DefaultApiClient } from './schema/openapi';
export type {
  Person,
  PersonChange,
  ProfileSearch,
  ProfileSearchResult,
  ProfileSearchStatus,
} from './schema/openapi';
