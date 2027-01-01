import {
  ApiBlueprint,
  configApiRef,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { MAPS_PLUGIN_ID } from '@beverts312/backstage-plugin-maps-common';
import { isMediaCollection } from '@beverts312/backstage-plugin-media-common';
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

/** Every building and person on one map, or the media assets. Off by default, as it needs the backend. */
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
 * A tab with the media assets of a collection on one map. Only if media may be on maps, and it
 * needs the backend.
 */
export const collectionContent = EntityContentBlueprint.makeWithOverrides({
  name: 'collection',
  factory(originalFactory, { apis }) {
    const isOn = apis
      .get(configApiRef)
      ?.getOptionalBoolean('maps.media.enabled');
    return originalFactory({
      path: '/map',
      title: 'Map',
      filter: entity => isOn === true && isMediaCollection(entity),
      loader: () => import('./CollectionMap').then(m => <m.CollectionMap />),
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
  extensions: [mapsApi, mapPage, locationCard, collectionContent],
  routes: { root: rootRouteRef },
});
