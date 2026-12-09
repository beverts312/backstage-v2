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

// Run `yarn start` in packages/dev-backend alongside: it has example feeds
// (served from its own /fixtures/rss) and mock users. The feeds page is at
// /rss and the home page (/home) has the feed widget.
createDevApp({
  features: [plugin, catalogPlugin, homePlugin, devSignIn],
});
