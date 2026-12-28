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

/** The Security tab of an entity page. */
export const securityContentRouteRef = createRouteRef();
