import {
  createExternalRouteRef,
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

/** One workflow run. */
export const runRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:namespace/workflows/:workflowId/:runId',
});

/** One schedule. */
export const scheduleRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:namespace/schedules/:scheduleId',
});

/** A scaffolder task, which can have started a run. */
export const taskRouteRef = createExternalRouteRef({
  params: ['taskId'],
  defaultTarget: 'scaffolder.ongoingTask',
});

/** The schedules in a namespace. */
export const schedulesRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:namespace/schedules',
});
