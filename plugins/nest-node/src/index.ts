/**
 * Node library for backend plugins that use Nest thermostats.
 *
 * @packageDocumentation
 */
export { nestServiceRef } from './serviceRef';
export { createNestService } from './createNestService';
export { NestCommandError, NestRateLimitError } from './errors';
export type { NestKnownState, NestService } from './types';
export type { NestEvent } from '@beverts312/backstage-plugin-nest-common';
