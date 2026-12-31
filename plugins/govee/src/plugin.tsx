import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  GOVEE_PLUGIN_ID,
  goveeStateReadPermission,
  isGoveeLight,
} from '@beverts312/backstage-plugin-govee-common';
import { DevicesBlueprint } from '@beverts312/backstage-plugin-lights-react';
import { ItemControlsBlueprint } from '@beverts312/backstage-plugin-places-react';
import { RiLightbulbFlashLine } from '@remixicon/react';
import { GoveeClient, goveeApiRef } from './api';
import { getItemDeviceId } from './planItem';
import { rootRouteRef } from './routes';

/** The Govee API, backed by the Govee backend. */
export const goveeApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: goveeApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new GoveeClient({ discoveryApi, fetchApi }),
    }),
});

/** All lights. */
export const goveePage = PageBlueprint.make({
  params: {
    path: '/govee',
    title: 'Govee lights',
    icon: <RiLightbulbFlashLine size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components/GoveePage').then(m => <m.GoveePage />),
  },
});

/** All lights on the page of the lights plugin, in apps that have it. */
export const devices = DevicesBlueprint.make({
  params: {
    brand: 'Govee',
    loader: () => import('./useGoveeListing').then(m => m.useGoveeListing),
  },
});

/** Controls on the entity page of Govee lights. */
export const controlsCard = EntityCardBlueprint.make({
  name: 'controls',
  params: {
    type: 'info',
    filter: isGoveeLight,
    loader: () => import('./components').then(m => <m.GoveeControlsCard />),
  },
});

/** Controls of lights on the floor plans of the places plugin. */
export const planControls = ItemControlsBlueprint.make({
  name: 'controls',
  params: {
    permission: goveeStateReadPermission,
    filter: item => getItemDeviceId(item) !== undefined,
    loader: () => import('./components').then(m => m.GoveeItemControls),
  },
});

/**
 * Frontend plugin to control Govee lights.
 *
 * @public
 */
export const goveePlugin = createFrontendPlugin({
  pluginId: GOVEE_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [goveeApi, goveePage, devices, controlsCard, planControls],
  routes: { root: rootRouteRef },
});
