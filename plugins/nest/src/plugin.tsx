import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  isNestThermostat,
  NEST_PLUGIN_ID,
} from '@beverts312/backstage-plugin-nest-common';
import { RiTempColdLine } from '@remixicon/react';
import { NestClient, nestApiRef } from './api';
import { rootRouteRef } from './routes';

/** The Nest API, backed by the Nest backend. */
export const nestApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: nestApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new NestClient({ discoveryApi, fetchApi }),
    }),
});

/** All thermostats. */
export const nestPage = PageBlueprint.make({
  params: {
    path: '/nest',
    title: 'Nest',
    icon: <RiTempColdLine size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components/NestPage').then(m => <m.NestPage />),
  },
});

/** Readings and controls on the entity page of Nest thermostats. */
export const controlsCard = EntityCardBlueprint.make({
  name: 'controls',
  params: {
    type: 'info',
    filter: isNestThermostat,
    loader: () => import('./components').then(m => <m.NestControlsCard />),
  },
});

/**
 * Frontend plugin to control Nest thermostats.
 *
 * @public
 */
export const nestPlugin = createFrontendPlugin({
  pluginId: NEST_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [nestApi, nestPage, controlsCard],
  routes: { root: rootRouteRef },
});
