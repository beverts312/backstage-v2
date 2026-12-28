import {
  createRouteRef,
  createSubRouteRef,
} from '@backstage/frontend-plugin-api';

/** The namespaces, at `/temporal`. */
export const rootRouteRef = createRouteRef();

/** The workflow runs in a namespace. */
export const workflowsRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:namespace/workflows',
});

/** The schedules in a namespace. */
export const schedulesRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:namespace/schedules',
});
