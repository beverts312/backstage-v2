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
  nestStateReadPermission,
} from '@beverts312/backstage-plugin-nest-common';
import { DevicesBlueprint } from '@beverts312/backstage-plugin-lights-react';
import { ItemControlsBlueprint } from '@beverts312/backstage-plugin-places-react';
import { RiTempColdLine } from '@remixicon/react';
import { NestClient, nestApiRef } from './api';
import { getItemDeviceId } from './planItem';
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

/** All thermostats on the page of the lights plugin, in apps that have it. */
export const devices = DevicesBlueprint.make({
  params: {
    brand: 'Nest',
    loader: () => import('./useNestListing').then(m => m.useNestListing),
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

/** Readings and controls of thermostats on the floor plans of the places plugin. */
export const planControls = ItemControlsBlueprint.make({
  name: 'controls',
  params: {
    permission: nestStateReadPermission,
    filter: item => getItemDeviceId(item) !== undefined,
    loader: () => import('./components').then(m => m.NestItemControls),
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
  extensions: [nestApi, nestPage, devices, controlsCard, planControls],
  routes: { root: rootRouteRef },
});
