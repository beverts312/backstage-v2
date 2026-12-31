/**
 * Node library that talks to TP-Link Kasa devices on the local network.
 *
 * @packageDocumentation
 */
export { createKasaService } from './createKasaService';
export { KasaCommandError } from './errors';
export { KASA_PROVIDER_ID, toKasaDevice } from './toDevice';
export type {
  KasaDevice,
  KasaDeviceSource,
  KasaDeviceType,
  KasaEvent,
  KasaOutlet,
  KasaService,
  KasaStateChange,
} from './types';
