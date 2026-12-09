import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { CLOUD_RESOURCES_PLUGIN_ID } from '@beverts312/backstage-plugin-cloud-resources-common';

/**
 * Frontend plugin with pages and cards for cloud resources in the catalog.
 *
 * @public
 */
export const cloudResourcesPlugin = createFrontendPlugin({
  pluginId: CLOUD_RESOURCES_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [],
});
