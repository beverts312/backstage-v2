import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  isRingDevice,
  RING_PLUGIN_ID,
} from '@beverts312/backstage-plugin-ring-common';
import { RiWebcamLine } from '@remixicon/react';
import { RingClient, ringApiRef } from './api';
import { rootRouteRef, smartHomeRouteRef } from './routes';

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

/** The events, exports and account, and at `link` the page that Ring opens to link one. */
export const ringPage = PageBlueprint.make({
  params: {
    path: '/ring',
    title: 'Ring',
    icon: <RiWebcamLine size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components').then(m => <m.RingPage />),
  },
});

/** What a doorbell or camera recorded. */
export const eventsContent = EntityContentBlueprint.make({
  name: 'events',
  params: {
    path: '/events',
    title: 'Events',
    filter: isRingDevice,
    loader: () => import('./components').then(m => <m.RingEventsContent />),
  },
});

/**
 * Frontend plugin for what Ring doorbells and cameras recorded, and the account. The smart
 * home plugin has the devices themselves.
 *
 * @public
 */
export const ringPlugin = createFrontendPlugin({
  pluginId: RING_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [ringApi, ringPage, eventsContent],
  routes: { root: rootRouteRef },
  externalRoutes: { smartHome: smartHomeRouteRef },
});
