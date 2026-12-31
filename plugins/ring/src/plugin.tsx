import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import {
  isRingDevice,
  RING_PLUGIN_ID,
  ringEventReadPermission,
} from '@beverts312/backstage-plugin-ring-common';
import { ItemControlsBlueprint } from '@beverts312/backstage-plugin-places-react';
import { RiWebcamLine } from '@remixicon/react';
import { RingClient, ringApiRef } from './api';
import { getItemDeviceId } from './planItem';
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

/** The devices, events and account, and at `link` the page that Ring opens to link one. */
export const ringPage = PageBlueprint.make({
  params: {
    path: '/ring',
    title: 'Ring',
    icon: <RiWebcamLine size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components').then(m => <m.RingPage />),
  },
});

/** Whether a doorbell or camera is online, its last event, and a snapshot on request. */
export const deviceCard = EntityCardBlueprint.make({
  name: 'device',
  params: {
    type: 'info',
    filter: isRingDevice,
    loader: () => import('./components').then(m => <m.RingDeviceCard />),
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

/** The last snapshot and live video on the floor plans of the places plugin. */
export const planControls = ItemControlsBlueprint.make({
  name: 'controls',
  params: {
    permission: ringEventReadPermission,
    filter: item => getItemDeviceId(item) !== undefined,
    loader: () => import('./components').then(m => m.RingItemControls),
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
  extensions: [ringApi, ringPage, deviceCard, eventsContent, planControls],
  routes: { root: rootRouteRef },
});
