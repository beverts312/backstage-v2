/**
 * Node library for backend plugins that read UniFi Protect.
 *
 * @packageDocumentation
 */
export { protectServiceRef } from './serviceRef';
export { createProtectService } from './createProtectService';
export type {
  ProtectConsoleStatus,
  ProtectDevice,
  ProtectDeviceRef,
  ProtectDeviceState,
  ProtectEvent,
  ProtectMeasure,
  ProtectService,
  ProtectSnapshot,
} from './types';
