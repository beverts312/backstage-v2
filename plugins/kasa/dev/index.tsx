import { createDevApp } from '@backstage/frontend-dev-utils';
import {
  ApiBlueprint,
  createFrontendModule,
  discoveryApiRef,
  IdentityApi,
} from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import { SignalClient } from '@backstage/plugin-signals';
import signalsPlugin from '@backstage/plugin-signals/alpha';
import { signalApiRef } from '@backstage/plugin-signals-react';
import placesPlugin from '@beverts312/backstage-plugin-places';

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

/**
 * Signals send the user's token as a WebSocket subprotocol, and browsers refuse
 * the characters in the users' mock tokens there. So this connects as the
 * default mock user, which gets the same Kasa signals: they go to everyone.
 */
const devSignals = createFrontendModule({
  pluginId: 'signals',
  extensions: [
    ApiBlueprint.make({
      params: defineParams =>
        defineParams({
          api: signalApiRef,
          deps: { discoveryApi: discoveryApiRef },
          factory: ({ discoveryApi }) =>
            SignalClient.create({
              discoveryApi,
              identity: {
                getCredentials: async () => ({ token: 'mock-user-token' }),
              } as IdentityApi,
            }),
        }),
    }),
  ],
});

// Run `yarn start` in packages/dev-backend alongside: it has fake Kasa devices,
// entities for them, and mock users. Open /kasa,
// /create for the example template, or one of them, such as
// /catalog/default/resource/example-kasa-strip. Some are in the house at
// /catalog/default/place/example-house/plan?layer=kasa/devices.
createDevApp({
  features: [
    plugin,
    catalogPlugin,
    placesPlugin,
    scaffolderPlugin,
    signalsPlugin,
    devSignals,
    devSignIn,
  ],
});
