/**
 * Common permissions and types for the Security plugin.
 *
 * The API client is generated from the OpenAPI spec in
 * `@beverts312/backstage-plugin-security-backend`; run `yarn generate` in that
 * package after changing it.
 *
 * @packageDocumentation
 */
export {
  bundlePolicySchema,
  MAX_BUNDLE_POLICIES,
  POLICY_BUNDLE_VERSION,
} from './bundle';
export type { BundlePolicy } from './bundle';
export {
  SECURITY_ENTITY_KINDS,
  SECURITY_ENTITY_RESOURCE_TYPE,
  SECURITY_PLUGIN_ID,
} from './constants';
export { exemptionCommentSchema, exemptionRequestSchema } from './exemptions';
export {
  securityExemptionApprovePermission,
  securityExemptionRequestPermission,
  securityFindingReadPermission,
  securityPermissions,
  securityPolicyManagePermission,
  securityPolicyReadPermission,
  securityReportCreatePermission,
} from './permissions';
export {
  normalizePolicyId,
  policyAcceptsResults,
  policyContentSchema,
  policyIdSchema,
  POLICY_STATE_CHANGES,
} from './policies';
export { complianceOf, policyAppliesTo, policyStatus } from './posture';
export type { PolicyCheck } from './posture';
export { VULNERABILITY_SEVERITIES, reportSchema } from './reports';
export * from './schema/openapi';
