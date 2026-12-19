/**
 * Core of the cloud resources importer: the provider interface, config,
 * entity naming and mapping from discovered resources to entities.
 *
 * @packageDocumentation
 */

export * from './config';
export * from './entity';
export * from './filters';
export * from './mappings';
export {
  allocateEntityNames,
  baseEntityName,
  resourceKey,
  slugify,
} from './naming';
export * from './types';
