/**
 * Node library for backend plugins that read Ubiquiti UniFi networks.
 *
 * @packageDocumentation
 */
export { ubiquitiServiceRef } from './serviceRef';
export { createUbiquitiService } from './createUbiquitiService';
export { readUbiquitiConsoleConfig, readUbiquitiConsoleEntry } from './config';
export type { UbiquitiConsoleConfig } from './config';
export {
  UbiquitiAnswerError,
  UbiquitiConsoleConnection,
} from './UbiquitiConsoleConnection';
export type {
  UbiquitiBinary,
  UbiquitiSocket,
  UbiquitiSocketHandlers,
} from './UbiquitiConsoleConnection';
export {
  getUbiquitiAssociationsPath,
  parseUbiquitiAssociations,
  readUbiquitiAssociations,
} from './associations';
export type { UbiquitiAssociation, UbiquitiAssociations } from './associations';
export { readUbiquitiCatalogRepo, UBIQUITI_BRANCH_PREFIX } from './catalogRepo';
export type { UbiquitiCatalogRepo } from './catalogRepo';
export type { UbiquitiConsole, UbiquitiService } from './types';
