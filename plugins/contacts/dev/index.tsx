import { createDevApp } from '@backstage/frontend-dev-utils';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import catalogGraphPlugin from '@backstage/plugin-catalog-graph/alpha';
import homePlugin from '@backstage/plugin-home/alpha';
import orgPlugin from '@backstage/plugin-org/alpha';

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

// Run `yarn start` in packages/dev-backend alongside, which has made-up contacts.
// Open /catalog/contacts/user/jane-example, or /catalog/default/user/alice, whom
// Jane has as a friend. The home page (/home) has the widget.
createDevApp({
  features: [
    plugin,
    homePlugin,
    catalogPlugin,
    orgPlugin,
    catalogGraphPlugin,
    devSignIn,
  ],
});
