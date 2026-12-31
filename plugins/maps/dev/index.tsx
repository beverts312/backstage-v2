import { createDevApp } from '@backstage/frontend-dev-utils';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import contactsPlugin from '@beverts312/backstage-plugin-contacts';
import placesPlugin from '@beverts312/backstage-plugin-places';

import plugin from '../src';

/** Sign in as one of the dev backend's users, as only some may see contacts. */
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

// Run `yarn start` in packages/dev-backend alongside, which has made-up places and contacts.
// Open /catalog/default/place/example-house, or /catalog/contacts/user/jane-example.
createDevApp({
  features: [plugin, contactsPlugin, placesPlugin, catalogPlugin, devSignIn],
});
