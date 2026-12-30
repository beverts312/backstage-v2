import { createDevApp } from '@backstage/frontend-dev-utils';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import mediaPlugin from '@beverts312/backstage-plugin-media';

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

// Run `yarn start` in packages/dev-backend alongside: it has a fake Ring with
// a linked account, and mock users. Open /ring, or
// http://localhost:7007/fixtures/ring/link to link the account as from Ring.
createDevApp({ features: [plugin, catalogPlugin, mediaPlugin, devSignIn] });
