/**
 * Catalog backend module that provides entities for Ubiquiti UniFi sites,
 * routers, switches and access points, and relates other entities to a site.
 *
 * @packageDocumentation
 */

export { catalogModuleUbiquiti as default } from './module';
export { UbiquitiEntityProvider } from './UbiquitiEntityProvider';
export { UbiquitiProcessor } from './UbiquitiProcessor';
