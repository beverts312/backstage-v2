import {
  ApiBlueprint,
  PageBlueprint,
  createExtensionInput,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import {
  PLACES_PLUGIN_ID,
  isPlace,
  placesPlacementWritePermission,
} from '@beverts312/backstage-plugin-places-common';
import {
  itemControlsDataRef,
  planLayerDataRef,
  roomSectionDataRef,
} from '@beverts312/backstage-plugin-places-react';
import { RiMap2Line } from '@remixicon/react';
import { isInPlace, isUnplacedDevice } from './api';
import { PlacesClient, placesApiRef } from './client';
import { planExtensionsApiRef } from './planExtensions';
import { rootRouteRef } from './routes';

/** The places API, backed by the places backend. */
export const placesApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: placesApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new PlacesClient({ discoveryApi, fetchApi }),
    }),
});

/**
 * The address, size and rooms of a building, or the building of a room or
 * outdoor place.
 */
export const overviewCard = EntityCardBlueprint.make({
  name: 'overview',
  params: {
    type: 'info',
    filter: isPlace,
    loader: () =>
      import('./components/PlaceOverviewCard').then(m => (
        <m.PlaceOverviewCard />
      )),
  },
});

/** Which places an entity of any kind is in, on the floor plan. */
export const locatedInCard = EntityCardBlueprint.make({
  name: 'located-in',
  params: {
    type: 'content',
    filter: isInPlace,
    loader: () =>
      import('./components/LocatedInCard').then(m => <m.LocatedInCard />),
  },
});

/** Puts a device that is in no place yet in one. Needs the places backend. */
export const setPlaceCard = EntityCardBlueprint.make({
  name: 'set-place',
  if: { permissions: { $contains: placesPlacementWritePermission.name } },
  params: {
    type: 'content',
    filter: isUnplacedDevice,
    loader: () => import('./components/SetPlace').then(m => <m.SetPlaceCard />),
  },
});

/**
 * The layers, room sections and controls that other plugins add. In an API, as an extension
 * can only be attached to one place, and both the page and the tab have them.
 */
export const planExtensionsApi = ApiBlueprint.makeWithOverrides({
  name: 'plan-extensions',
  inputs: {
    // The blueprints attach them to the tab, which had them before.
    layers: createExtensionInput([planLayerDataRef], {
      replaces: [{ id: 'entity-content:places/plan', input: 'layers' }],
    }),
    sections: createExtensionInput([roomSectionDataRef], {
      replaces: [{ id: 'entity-content:places/plan', input: 'sections' }],
    }),
    controls: createExtensionInput([itemControlsDataRef]),
  },
  factory: (originalFactory, { inputs }) =>
    originalFactory(defineParams =>
      defineParams({
        api: planExtensionsApiRef,
        deps: {},
        factory: () => ({
          layers: inputs.layers.map(layer => layer.get(planLayerDataRef)),
          sections: inputs.sections.map(section =>
            section.get(roomSectionDataRef),
          ),
          controls: inputs.controls.map(controls =>
            controls.get(itemControlsDataRef),
          ),
        }),
      }),
    ),
});

/** The floor plans of a building, room or outdoor place, and what is in it. */
export const planContent = EntityContentBlueprint.make({
  name: 'plan',
  params: {
    path: '/plan',
    title: 'Floor plan',
    filter: isPlace,
    loader: () =>
      import('./components/PlacePlanContent').then(m => <m.PlacePlanContent />),
  },
});

/** The floor plans of all buildings, without looking for them in the catalog. */
export const floorPlanPage = PageBlueprint.make({
  params: {
    path: '/floor-plan',
    title: 'Floor plans',
    icon: <RiMap2Line size={20} />,
    routeRef: rootRouteRef,
    loader: () =>
      import('./components/FloorPlanPage').then(m => <m.FloorPlanPage />),
  },
});

/**
 * Frontend plugin that shows floor plans on a page of their own and on the entity
 * pages of buildings and rooms, and where things are on theirs.
 *
 * @public
 */
export const placesPlugin = createFrontendPlugin({
  pluginId: PLACES_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [
    placesApi,
    planExtensionsApi,
    floorPlanPage,
    overviewCard,
    locatedInCard,
    setPlaceCard,
    planContent,
  ],
  routes: { root: rootRouteRef },
});
