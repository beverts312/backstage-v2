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
  isHueControllable,
} from '@beverts312/backstage-plugin-hue-common';
import { LightsSectionBlueprint } from '@beverts312/backstage-plugin-lights-react';
import { RiLightbulbLine } from '@remixicon/react';
import { HueClient, hueApiRef } from './api';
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
export const lightsSection = LightsSectionBlueprint.make({
  params: {
    title: 'Philips Hue',
    loader: () =>
      import('./components/HueLightsSection').then(m => m.HueLightsSection),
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

/**
 * Frontend plugin to control Philips Hue lights.
 *
 * @public
 */
export const huePlugin = createFrontendPlugin({
  pluginId: HUE_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [hueApi, huePage, lightsSection, controlsCard],
  routes: { root: rootRouteRef },
});
