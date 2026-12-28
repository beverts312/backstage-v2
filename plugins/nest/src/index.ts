/**
 * Controls for Nest thermostats in Backstage.
 *
 * @packageDocumentation
 */

export { nestPlugin as default } from './plugin';
export { nestApiRef, NestClient } from './api';
export type { NestApi } from './api';
export { NestControls, NestControlsCard, NestPage } from './components';
