import {
  createExternalRouteRef,
  createRouteRef,
} from '@backstage/frontend-plugin-api';

/** The route to the page with all media assets. */
export const rootRouteRef = createRouteRef();

/** The tab with all collections. */
export const collectionsRouteRef = createRouteRef();

/** The tab with the latest workflow runs. */
export const workflowRunsRouteRef = createRouteRef();

/** The tab with the user's imports of many files. */
export const importsRouteRef = createRouteRef();

/** The tab with scans for files to import. */
export const scansRouteRef = createRouteRef();

/** A workflow run in the Temporal plugin, if the app has it. */
export const temporalRunRouteRef = createExternalRouteRef({
  params: ['namespace', 'workflowId', 'runId'],
  defaultTarget: 'temporal.workflowRun',
});
