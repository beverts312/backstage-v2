/**
 * Shows security policies, findings and CVEs of catalog entities.
 *
 * @packageDocumentation
 */

export { securityPlugin as default } from './plugin';
export { securityApiRef, SecurityClient } from './api';
export type { SecurityApi } from './api';
export { SecurityContent, SecurityPostureCard } from './components';
