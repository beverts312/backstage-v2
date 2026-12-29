import { createDevApp } from '@backstage/frontend-dev-utils';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import catalogGraphPlugin from '@backstage/plugin-catalog-graph/alpha';
import cloudResourcesPlugin from '@beverts312/backstage-plugin-cloud-resources';
import storagePlugin from '@beverts312/backstage-plugin-storage';

import plugin from '../src';

/**
 * Sign in as one of the dev backend's users. The catalog goes by its real
 * permission policy, so each user sees what they would in the app.
 */
const devSignIn = createFrontendModule({
  pluginId: 'app',
  extensions: [
    SignInPageBlueprint.make({
      params: {
        loader: async () => (await import('./DevSignInPage')).DevSignInPage,
      },
    }),
  ],
});

// Run `yarn start` in packages/dev-backend alongside, which has example media, and open
// /media. To import a file, sign in as Ada Admin and open
// /catalog/default/resource/prod-assets/objects.
createDevApp({
  features: [
    plugin,
    catalogPlugin,
    catalogGraphPlugin,
    cloudResourcesPlugin,
    storagePlugin,
    devSignIn,
  ],
});
