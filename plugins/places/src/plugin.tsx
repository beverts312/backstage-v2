import {
  createExtensionInput,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import {
  PLACES_PLUGIN_ID,
  isPlace,
} from '@beverts312/backstage-plugin-places-common';
import {
  planLayerDataRef,
  roomSectionDataRef,
} from '@beverts312/backstage-plugin-places-react';
import { isInPlace } from './api';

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

/**
 * The floor plans of a building, room or outdoor place, and what is in it, with the layers
 * and room sections that other plugins add to them.
 */
export const planContent = EntityContentBlueprint.makeWithOverrides({
  name: 'plan',
  inputs: {
    layers: createExtensionInput([planLayerDataRef]),
    sections: createExtensionInput([roomSectionDataRef]),
  },
  factory: (originalFactory, { inputs }) =>
    originalFactory({
      path: '/plan',
      title: 'Floor plan',
      filter: isPlace,
      loader: () =>
        import('./components/PlacePlanContent').then(m => (
          <m.PlacePlanContent
            layers={inputs.layers.map(layer => layer.get(planLayerDataRef))}
            sections={inputs.sections.map(section =>
              section.get(roomSectionDataRef),
            )}
          />
        )),
    }),
});

/**
 * Frontend plugin that shows buildings and rooms on their entity pages, and
 * where things are on theirs.
 *
 * @public
 */
export const placesPlugin = createFrontendPlugin({
  pluginId: PLACES_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [overviewCard, locatedInCard, planContent],
});
