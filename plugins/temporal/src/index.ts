/**
 * Browse Temporal namespaces and workflow runs in Backstage.
 *
 * @packageDocumentation
 */

export { temporalPlugin as default } from './plugin';
export { temporalApiRef, TemporalClient } from './api';
export type { TemporalApi, TemporalWorkflowRunQuery } from './api';
