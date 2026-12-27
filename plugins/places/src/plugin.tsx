import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import {
  PLACES_PLUGIN_ID,
  isPlace,
} from '@beverts312/backstage-plugin-places-common';

/** The address, size and rooms of a building, or the building of a room. */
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

/** The floor plans of a building or room, and what is in it. */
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

/**
 * Frontend plugin that shows buildings and rooms on their entity pages.
 *
 * @public
 */
export const placesPlugin = createFrontendPlugin({
  pluginId: PLACES_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [overviewCard, planContent],
});
