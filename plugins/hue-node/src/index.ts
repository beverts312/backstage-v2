/**
 * Node library for backend plugins that use Philips Hue lights.
 *
 * @packageDocumentation
 */
export { hueServiceRef } from './serviceRef';
export { createHueService } from './createHueService';
export { HueCommandError } from './errors';
export type { HueBridgeStatus, HueEvent, HueService } from './types';
