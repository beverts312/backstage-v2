/**
 * Node library for backend plugins that use Govee lights.
 *
 * @packageDocumentation
 */
export { goveeServiceRef } from './serviceRef';
export { createGoveeService } from './createGoveeService';
export { GoveeCommandError, GoveeRateLimitError } from './errors';
export type { GoveeService } from './types';
export type { GoveeEvent } from '@beverts312/backstage-plugin-govee-common';
