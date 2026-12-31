import {
  configApiRef,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { getEmbeddedMap } from './getEmbeddedMap';

/** A map of a building or contact, if there is a key for it. */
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
  pluginId: 'maps',
  info: { packageJson: () => import('../package.json') },
  extensions: [locationCard],
});
