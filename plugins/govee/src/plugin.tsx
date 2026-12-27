import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  GOVEE_PLUGIN_ID,
  isGoveeLight,
} from '@beverts312/backstage-plugin-govee-common';
import { GoveeClient, goveeApiRef } from './api';

/** The Govee API, backed by the Govee backend. */
export const goveeApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: goveeApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new GoveeClient({ discoveryApi, fetchApi }),
    }),
});

/** Controls on the entity page of Govee lights. */
export const controlsCard = EntityCardBlueprint.make({
  name: 'controls',
  params: {
    type: 'info',
    filter: isGoveeLight,
    loader: () => import('./components').then(m => <m.GoveeControlsCard />),
  },
});

/**
 * Frontend plugin to control Govee lights.
 *
 * @public
 */
export const goveePlugin = createFrontendPlugin({
  pluginId: GOVEE_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [goveeApi, controlsCard],
});
