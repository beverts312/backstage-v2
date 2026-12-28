import { createPermission } from '@backstage/plugin-permission-common';
import { SECURITY_ENTITY_RESOURCE_TYPE } from './constants';

/**
 * Permission to see policies and compliance frameworks, but not which entities
 * pass or fail them.
 *
 * @public
 */
export const securityPolicyReadPermission = createPermission({
  name: 'security.policy.read',
  attributes: { action: 'read' },
});

/**
 * Permission to create, change, import and retire policies and frameworks.
 *
 * @public
 */
export const securityPolicyManagePermission = createPermission({
  name: 'security.policy.manage',
  attributes: { action: 'update' },
});

/**
 * Permission to see the compliance, findings, CVEs and exemptions of an entity.
 *
 * @public
 */
export const securityFindingReadPermission = createPermission({
  name: 'security.finding.read',
  attributes: { action: 'read' },
  resourceType: SECURITY_ENTITY_RESOURCE_TYPE,
});

/**
 * Permission to request an exemption for an entity.
 *
 * @public
 */
export const securityExemptionRequestPermission = createPermission({
  name: 'security.exemption.request',
  attributes: { action: 'create' },
  resourceType: SECURITY_ENTITY_RESOURCE_TYPE,
});

/**
 * Permission to approve, reject and revoke exemptions.
 *
 * @public
 */
export const securityExemptionApprovePermission = createPermission({
  name: 'security.exemption.approve',
  attributes: { action: 'update' },
});

/**
 * Permission to report the results of a scan. It is meant for the access tokens
 * of scanners and CI jobs, not for users.
 *
 * @public
 */
export const securityReportCreatePermission = createPermission({
  name: 'security.report.create',
  attributes: { action: 'create' },
});

/**
 * All permissions defined by the Security plugin.
 *
 * @public
 */
export const securityPermissions = [
  securityPolicyReadPermission,
  securityPolicyManagePermission,
  securityFindingReadPermission,
  securityExemptionRequestPermission,
  securityExemptionApprovePermission,
  securityReportCreatePermission,
];
