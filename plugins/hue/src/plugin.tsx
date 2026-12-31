import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  HUE_PLUGIN_ID,
  hueStateReadPermission,
  isHueControllable,
} from '@beverts312/backstage-plugin-hue-common';
import { DevicesBlueprint } from '@beverts312/backstage-plugin-lights-react';
import { ItemControlsBlueprint } from '@beverts312/backstage-plugin-places-react';
import { RiLightbulbLine } from '@remixicon/react';
import { HueClient, hueApiRef } from './api';
import { getItemTarget } from './planItem';
import { rootRouteRef } from './routes';

/** The Hue API, backed by the Hue backend. */
export const hueApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: hueApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new HueClient({ discoveryApi, fetchApi }),
    }),
});

/** All lights by room. */
export const huePage = PageBlueprint.make({
  params: {
    path: '/hue',
    title: 'Hue lights',
    icon: <RiLightbulbLine size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components/HuePage').then(m => <m.HuePage />),
  },
});

/** All lights on the page of the lights plugin, in apps that have it. */
export const devices = DevicesBlueprint.make({
  params: {
    brand: 'Philips Hue',
    loader: () => import('./useHueListing').then(m => m.useHueListing),
  },
});

/** Controls on the entity page of Hue lights, rooms and zones. */
export const controlsCard = EntityCardBlueprint.make({
  name: 'controls',
  params: {
    type: 'info',
    filter: isHueControllable,
    loader: () => import('./components').then(m => <m.HueControlsCard />),
  },
});

/** Controls of lights on the floor plans of the places plugin. */
export const planControls = ItemControlsBlueprint.make({
  name: 'controls',
  params: {
    permission: hueStateReadPermission,
    filter: item => getItemTarget(item) !== undefined,
    loader: () => import('./components').then(m => m.HueItemControls),
  },
});

/**
 * Frontend plugin to control Philips Hue lights.
 *
 * @public
 */
export const huePlugin = createFrontendPlugin({
  pluginId: HUE_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [hueApi, huePage, devices, controlsCard, planControls],
  routes: { root: rootRouteRef },
});
