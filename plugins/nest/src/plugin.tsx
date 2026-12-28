import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  isNestThermostat,
  NEST_PLUGIN_ID,
} from '@beverts312/backstage-plugin-nest-common';
import { NestClient, nestApiRef } from './api';

/** The Nest API, backed by the Nest backend. */
export const nestApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: nestApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new NestClient({ discoveryApi, fetchApi }),
    }),
});

/** Readings and controls on the entity page of Nest thermostats. */
export const controlsCard = EntityCardBlueprint.make({
  name: 'controls',
  params: {
    type: 'info',
    filter: isNestThermostat,
    loader: () => import('./components').then(m => <m.NestControlsCard />),
  },
});

/**
 * Frontend plugin to control Nest thermostats.
 *
 * @public
 */
export const nestPlugin = createFrontendPlugin({
  pluginId: NEST_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [nestApi, controlsCard],
});
