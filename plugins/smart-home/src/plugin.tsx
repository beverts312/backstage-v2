import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { ItemControlsBlueprint } from '@beverts312/backstage-plugin-places-react';
import {
  isDevice,
  SMART_HOME_PLUGIN_ID,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  SmartHomeClient,
  smartHomeApiRef,
} from '@beverts312/backstage-plugin-smart-home-react';
import { RiHomeWifiLine } from '@remixicon/react';
import { isDeviceItem } from './planItem';
import { rootRouteRef } from './routes';

/** The smart home API, backed by the smart home backend. */
export const smartHomeApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: smartHomeApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new SmartHomeClient({ discoveryApi, fetchApi }),
    }),
});

/** The devices of all vendors, to group and filter together. */
export const smartHomePage = PageBlueprint.make({
  params: {
    path: '/smart-home',
    title: 'Smart home',
    icon: <RiHomeWifiLine size={20} />,
    routeRef: rootRouteRef,
    loader: () =>
      import('./components/SmartHomePage').then(m => <m.SmartHomePage />),
  },
});

/** What a device can do, on its entity page. */
export const controlsCard = EntityCardBlueprint.make({
  name: 'controls',
  params: {
    type: 'info',
    filter: isDevice,
    loader: () =>
      import('./components/DeviceControlsCard').then(m => (
        <m.DeviceControlsCard />
      )),
  },
});

/**
 * Controls of devices on the floor plans of the places plugin. They have no permission
 * here, as each capability has its own.
 */
export const planControls = ItemControlsBlueprint.make({
  name: 'controls',
  params: {
    filter: isDeviceItem,
    loader: () =>
      import('./components/DeviceItemControls').then(m => m.DeviceItemControls),
  },
});

/**
 * Frontend plugin for the smart home devices of every vendor.
 *
 * @public
 */
export const smartHomePlugin = createFrontendPlugin({
  pluginId: SMART_HOME_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [smartHomeApi, smartHomePage, controlsCard, planControls],
  routes: { root: rootRouteRef },
});
