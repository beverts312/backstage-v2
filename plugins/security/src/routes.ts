import {
  createRouteRef,
  createSubRouteRef,
} from '@backstage/frontend-plugin-api';

/** The pages of the plugin, at `/security`. */
export const rootRouteRef = createRouteRef();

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

/** The exemptions. */
export const exemptionsRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/exemptions',
});

/** The Security tab of an entity page. */
export const securityContentRouteRef = createRouteRef();
