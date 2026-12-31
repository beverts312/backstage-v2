import {
  createExternalRouteRef,
  createRouteRef,
} from '@backstage/frontend-plugin-api';

/** The Ring page. Its paths below are the plugin's own. */
export const rootRouteRef = createRouteRef();

/** The page of the smart home plugin, with whether devices are online and live video. */
export const smartHomeRouteRef = createExternalRouteRef({
  defaultTarget: 'smart-home.root',
});
