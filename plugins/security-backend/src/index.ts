/**
 * Backend for the Security plugin.
 *
 * @packageDocumentation
 */
export { securityPlugin as default } from './plugin';
export {
  createSecurityEntityConditionalDecision,
  isEntityOwner,
  securityEntityConditions,
  securityEntityPermissionResourceRef,
  securityEntityRules,
} from './permissions';
export type { SecurityEntity, SecurityEntityFilter } from './permissions';
