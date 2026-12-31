import { createFrontendPlugin } from '@backstage/frontend-plugin-api';

/**
 * Frontend plugin that shows where things in the catalog are on Google Maps.
 *
 * @public
 */
export const mapsPlugin = createFrontendPlugin({
  pluginId: 'maps',
  info: { packageJson: () => import('../package.json') },
  extensions: [],
});
