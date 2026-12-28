/**
 * Node library for backend plugins that use Temporal.
 *
 * @packageDocumentation
 */
export { temporalClientServiceRef } from './serviceRef';
export { createTemporalClientService } from './createTemporalClientService';
export { readTemporalConfig } from './config';
export type {
  TemporalConfig,
  TemporalConnectionConfig,
  TemporalTlsConfig,
} from './config';
export type {
  TemporalClientService,
  TemporalNamespace,
  TemporalNamespaceError,
  TemporalNamespaceList,
} from './types';
