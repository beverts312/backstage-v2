import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import {
  isUbiquitiDevice,
  isUbiquitiSite,
  UBIQUITI_PLUGIN_ID,
  ubiquitiDeviceReadPermission,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { ItemControlsBlueprint } from '@beverts312/backstage-plugin-places-react';
import { UbiquitiClient, ubiquitiApiRef } from './api';
import { getItemDevice } from './planItem';

/** The Ubiquiti API, backed by the Ubiquiti backend. */
export const ubiquitiApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: ubiquitiApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new UbiquitiClient({ discoveryApi, fetchApi }),
    }),
});

/** The console and number of devices of a site. */
export const siteOverviewCard = EntityCardBlueprint.make({
  name: 'site-overview',
  params: {
    type: 'info',
    filter: isUbiquitiSite,
    loader: () =>
      import('./components').then(m => <m.UbiquitiSiteOverviewCard />),
  },
});

/** The devices of a site, with their live status. */
export const siteDevicesCard = EntityCardBlueprint.make({
  name: 'site-devices',
  params: {
    filter: isUbiquitiSite,
    loader: () =>
      import('./components').then(m => <m.UbiquitiSiteDevicesCard />),
  },
});

/** The other entities that belong to a site. */
export const siteAssociatedCard = EntityCardBlueprint.make({
  name: 'site-associated',
  params: {
    filter: isUbiquitiSite,
    loader: () =>
      import('./components').then(m => <m.UbiquitiSiteAssociatedCard />),
  },
});

/** The devices of a site, with their live status, addresses and firmware. */
export const siteDevicesContent = EntityContentBlueprint.make({
  name: 'devices',
  params: {
    path: '/devices',
    title: 'Devices',
    filter: isUbiquitiSite,
    loader: () =>
      import('./components').then(m => <m.UbiquitiDevicesContent />),
  },
});

/** The clients that are connected to a site, to see and import. */
export const siteClientsContent = EntityContentBlueprint.make({
  name: 'clients',
  params: {
    path: '/clients',
    title: 'Clients',
    filter: isUbiquitiSite,
    loader: () =>
      import('./components').then(m => <m.UbiquitiClientsContent />),
  },
});

/** The live status of a router, switch or access point. */
export const deviceCard = EntityCardBlueprint.make({
  name: 'device',
  params: {
    type: 'info',
    filter: isUbiquitiDevice,
    loader: () => import('./components').then(m => <m.UbiquitiDeviceCard />),
  },
});

/** The live status of devices on the floor plans of the places plugin. */
export const planControls = ItemControlsBlueprint.make({
  name: 'controls',
  params: {
    permission: ubiquitiDeviceReadPermission,
    filter: item => getItemDevice(item) !== undefined,
    loader: () => import('./components').then(m => m.UbiquitiItemStatus),
  },
});

/**
 * Frontend plugin that shows Ubiquiti UniFi sites and devices on their entity
 * pages.
 *
 * @public
 */
export const ubiquitiPlugin = createFrontendPlugin({
  pluginId: UBIQUITI_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [
    ubiquitiApi,
    siteOverviewCard,
    siteDevicesCard,
    siteAssociatedCard,
    siteDevicesContent,
    siteClientsContent,
    deviceCard,
    planControls,
  ],
});
