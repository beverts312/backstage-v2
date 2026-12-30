import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  isKasaDevice,
  KASA_PLUGIN_ID,
  kasaStateReadPermission,
} from '@beverts312/backstage-plugin-kasa-common';
import { LightsSectionBlueprint } from '@beverts312/backstage-plugin-lights-react';
import { PlanLayerBlueprint } from '@beverts312/backstage-plugin-places-react';
import { RiPlugLine } from '@remixicon/react';
import { KasaClient, kasaApiRef } from './api';
import { rootRouteRef } from './routes';

/** The Kasa API, backed by the Kasa backend. */
export const kasaApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: kasaApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new KasaClient({ discoveryApi, fetchApi }),
    }),
});

/** All devices. */
export const kasaPage = PageBlueprint.make({
  params: {
    path: '/kasa',
    title: 'Kasa',
    icon: <RiPlugLine size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components/KasaPage').then(m => <m.KasaPage />),
  },
});

/** All devices on the page of the lights plugin, in apps that have it. */
export const devicesSection = LightsSectionBlueprint.make({
  params: {
    title: 'Kasa',
    loader: () =>
      import('./components/KasaDevicesSection').then(m => m.KasaDevicesSection),
  },
});

/** Controls and health on the entity page of Kasa devices. */
export const controlsCard = EntityCardBlueprint.make({
  name: 'controls',
  params: {
    type: 'info',
    filter: isKasaDevice,
    loader: () => import('./components').then(m => <m.KasaControlsCard />),
  },
});

/** What is switched on, on the floor plans of the places plugin. */
export const planLayer = PlanLayerBlueprint.make({
  name: 'devices',
  params: {
    title: 'Kasa',
    permission: kasaStateReadPermission,
    loader: () => import('./useKasaLayer').then(m => m.useKasaLayer),
  },
});

/**
 * Frontend plugin to control TP-Link Kasa devices.
 *
 * @public
 */
export const kasaPlugin = createFrontendPlugin({
  pluginId: KASA_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [kasaApi, kasaPage, devicesSection, controlsCard, planLayer],
  routes: { root: rootRouteRef },
});
