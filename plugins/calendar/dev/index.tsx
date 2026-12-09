import { createDevApp } from '@backstage/frontend-dev-utils';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import homePlugin from '@backstage/plugin-home/alpha';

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

// Run `yarn start` in packages/dev-backend alongside: it has example events,
// users, groups and catalog entities, and the app's permission policy. The
// home page (/home) has the calendar's widgets, and entity pages its card.
createDevApp({
  features: [plugin, catalogPlugin, homePlugin, devSignIn],
});
