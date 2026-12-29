import {
  createRouteRef,
  createSubRouteRef,
} from '@backstage/frontend-plugin-api';

/** The pages of the plugin, at `/security`. */
export const rootRouteRef = createRouteRef();

/** Findings, with filters. */
export const findingsRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/findings',
});

/** How entities do, with filters. */
export const entitiesRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/entities',
});

/** The CVEs, with filters. */
export const vulnerabilitiesRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/vulnerabilities',
});

/** One CVE. */
export const vulnerabilityRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/vulnerabilities/:vulnerabilityId',
});

/** The policies. */
export const policiesRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/policies',
});

/** One policy. */
export const policyRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/policies/:policyId',
});

/** The editor of a policy, for admins. */
export const editPolicyRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/policies/:policyId/edit',
});

/** The editor for a new policy. Not below policies, as any ID can be there. */
export const newPolicyRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/new-policy',
});

/** The frameworks. */
export const frameworksRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/frameworks',
});

/** One framework, with its controls. */
export const frameworkRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/frameworks/:frameworkId',
});

/** The editor of a framework, for admins. */
export const editFrameworkRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/frameworks/:frameworkId/edit',
});

/** The editor for a new framework. */
export const newFrameworkRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/new-framework',
});

/** The exemptions. */
export const exemptionsRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/exemptions',
});

/** The Security tab of an entity page. */
export const securityContentRouteRef = createRouteRef();
