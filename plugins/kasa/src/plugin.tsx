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
} from '@beverts312/backstage-plugin-kasa-common';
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

/** Controls and health on the entity page of Kasa devices. */
export const controlsCard = EntityCardBlueprint.make({
  name: 'controls',
  params: {
    type: 'info',
    filter: isKasaDevice,
    loader: () => import('./components').then(m => <m.KasaControlsCard />),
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
  extensions: [kasaApi, kasaPage, controlsCard],
  routes: { root: rootRouteRef },
});
