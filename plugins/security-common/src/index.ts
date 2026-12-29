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
  bundleFrameworkSchema,
  bundlePolicySchema,
  MAX_BUNDLE_FRAMEWORKS,
  MAX_BUNDLE_POLICIES,
  POLICY_BUNDLE_VERSION,
} from './bundle';
export type { BundleFramework, BundlePolicy } from './bundle';
export {
  SECURITY_ENTITY_KINDS,
  SECURITY_ENTITY_RESOURCE_TYPE,
  SECURITY_PLUGIN_ID,
} from './constants';
export { exemptionCommentSchema, exemptionRequestSchema } from './exemptions';
export {
  compareControlIds,
  frameworkContentSchema,
  frameworkControlSchema,
  frameworkIdSchema,
  MAX_FRAMEWORK_CONTROLS,
} from './frameworks';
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
export {
  complianceOf,
  controlStatus,
  policyAppliesTo,
  policyStatus,
} from './posture';
export type { PolicyCheck } from './posture';
export { VULNERABILITY_SEVERITIES, reportSchema } from './reports';
export * from './schema/openapi';
