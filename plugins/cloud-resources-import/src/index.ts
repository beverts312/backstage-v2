/**
 * Core of the cloud resources importer: the provider interface, config,
 * entity naming, mapping from discovered resources to entities, and the plan
 * of what to change in the entity repo.
 *
 * @packageDocumentation
 */

export * from './config';
export * from './discovery';
export { linkDnsRecords } from './dnsLinks';
export * from './entity';
export * from './fields';
export * from './filters';
export * from './format';
export * from './fs';
export * from './github';
export * from './markdown';
export * from './mappings';
export {
  allocateEntityNames,
  baseEntityName,
  resourceKey,
  slugify,
} from './naming';
export * from './plan';
export * from './repo';
export * from './types';
