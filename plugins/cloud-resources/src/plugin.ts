import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import {
  accessCard,
  accountContent,
  diagramContent,
  detailsCard,
  neighborhoodCard,
  overviewCard,
  relatedResourcesCard,
  topologyContent,
  vendorFilter,
} from './extensions';
import { diagramRouteRef } from './routes';
import { CLOUD_RESOURCES_PLUGIN_ID } from '@beverts312/backstage-plugin-cloud-resources-common';

/**
 * Frontend plugin with pages and cards for cloud resources in the catalog.
 *
 * @public
 */
export const cloudResourcesPlugin = createFrontendPlugin({
  pluginId: CLOUD_RESOURCES_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  routes: { diagram: diagramRouteRef },
  extensions: [
    overviewCard,
    detailsCard,
    relatedResourcesCard,
    accessCard,
    neighborhoodCard,
    accountContent,
    topologyContent,
    diagramContent,
    vendorFilter,
  ],
});
