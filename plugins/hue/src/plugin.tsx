import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  HUE_PLUGIN_ID,
  isHueControllable,
} from '@beverts312/backstage-plugin-hue-common';
import { HueClient, hueApiRef } from './api';

/** The Hue API, backed by the Hue backend. */
export const hueApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: hueApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new HueClient({ discoveryApi, fetchApi }),
    }),
});

/** Controls on the entity page of Hue lights, rooms and zones. */
export const controlsCard = EntityCardBlueprint.make({
  name: 'controls',
  params: {
    type: 'info',
    filter: isHueControllable,
    loader: () => import('./components').then(m => <m.HueControlsCard />),
  },
});

/**
 * Frontend plugin to control Philips Hue lights.
 *
 * @public
 */
export const huePlugin = createFrontendPlugin({
  pluginId: HUE_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [hueApi, controlsCard],
});
