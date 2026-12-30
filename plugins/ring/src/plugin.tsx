import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { RING_PLUGIN_ID } from '@beverts312/backstage-plugin-ring-common';
import { RiWebcamLine } from '@remixicon/react';
import { RingClient, ringApiRef } from './api';
import { rootRouteRef } from './routes';

/** The Ring API, backed by the Ring backend. */
export const ringApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: ringApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new RingClient({ discoveryApi, fetchApi }),
    }),
});

/** The account, and at `link` the page that Ring opens to link one. */
export const ringPage = PageBlueprint.make({
  params: {
    path: '/ring',
    title: 'Ring',
    icon: <RiWebcamLine size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components').then(m => <m.RingPage />),
  },
});

/**
 * Frontend plugin for Ring doorbells and cameras.
 *
 * @public
 */
export const ringPlugin = createFrontendPlugin({
  pluginId: RING_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [ringApi, ringPage],
  routes: { root: rootRouteRef },
});
