import {
  ApiBlueprint,
  configApiRef,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { MAPS_PLUGIN_ID } from '@beverts312/backstage-plugin-maps-common';
import { RiMapPin2Line } from '@remixicon/react';
import { MapsClient, mapsApiRef } from './api';
import { getEmbeddedMap } from './getEmbeddedMap';
import { rootRouteRef } from './routes';

/** The maps API, backed by the maps backend. */
export const mapsApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: mapsApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new MapsClient({ discoveryApi, fetchApi }),
    }),
});

/** Every building and person on one map. Off by default, as it needs the backend. */
export const mapPage = PageBlueprint.make({
  disabled: true,
  params: {
    path: '/map',
    title: 'Map',
    icon: <RiMapPin2Line size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./MapPage').then(m => <m.MapPage />),
  },
});

/** A map of a building, person or media asset, if there is a key for it. */
export const locationCard = EntityCardBlueprint.makeWithOverrides({
  name: 'location',
  factory(originalFactory, { apis }) {
    const config = apis.get(configApiRef);
    return originalFactory({
      type: 'info',
      filter: entity =>
        config !== undefined && getEmbeddedMap(entity, config) !== undefined,
      loader: () => import('./MapCard').then(m => <m.MapCard />),
    });
  },
});

/**
 * Frontend plugin that shows where things in the catalog are on Google Maps.
 *
 * @public
 */
export const mapsPlugin = createFrontendPlugin({
  pluginId: MAPS_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [mapsApi, mapPage, locationCard],
  routes: { root: rootRouteRef },
});
