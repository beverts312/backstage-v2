import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { TEMPORAL_PLUGIN_ID } from '@beverts312/backstage-plugin-temporal-common';
import { RiFlowChart } from '@remixicon/react';
import { TemporalClient, temporalApiRef } from './api';
import {
  rootRouteRef,
  runRouteRef,
  scheduleRouteRef,
  schedulesRouteRef,
  taskRouteRef,
  workflowsRouteRef,
} from './routes';

/** The Temporal API, backed by the Temporal backend. */
export const temporalApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: temporalApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new TemporalClient({ discoveryApi, fetchApi }),
    }),
});

/** Namespaces, and what is in them. Also a sidebar item. */
export const temporalPage = PageBlueprint.make({
  params: {
    path: '/temporal',
    title: 'Temporal',
    icon: <RiFlowChart size={20} />,
    routeRef: rootRouteRef,
    loader: () =>
      import('./components/TemporalPage').then(m => <m.TemporalPage />),
  },
});

/**
 * Frontend plugin to browse Temporal.
 *
 * @public
 */
export const temporalPlugin = createFrontendPlugin({
  pluginId: TEMPORAL_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [temporalApi, temporalPage],
  routes: {
    root: rootRouteRef,
    workflows: workflowsRouteRef,
    workflowRun: runRouteRef,
    schedules: schedulesRouteRef,
    schedule: scheduleRouteRef,
  },
  externalRoutes: { scaffolderTask: taskRouteRef },
});
