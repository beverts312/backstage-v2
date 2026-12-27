import { createDevApp } from '@backstage/frontend-dev-utils';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import catalogPlugin from '@backstage/plugin-catalog/alpha';

import plugin from '../src';

/**
 * Sign in as one of the dev backend's users. Permission checks go to its
 * real permission policy, so each user sees what they would in the app.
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

// Run `yarn start` in packages/dev-backend alongside: it has a fake console,
// entities for what is on it and mock users. Open the site at
// /catalog/default/resource/ubiquiti-site-home-default.
createDevApp({ features: [plugin, catalogPlugin, devSignIn] });
