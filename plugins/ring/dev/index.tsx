import { createDevApp } from '@backstage/frontend-dev-utils';
import {
  ApiBlueprint,
  createFrontendModule,
  discoveryApiRef,
  IdentityApi,
} from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { SignalClient } from '@backstage/plugin-signals';
import signalsPlugin from '@backstage/plugin-signals/alpha';
import { signalApiRef } from '@backstage/plugin-signals-react';
import mediaPlugin from '@beverts312/backstage-plugin-media';
import smartHomePlugin from '@beverts312/backstage-plugin-smart-home';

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
 * default mock user, who is in the dev backend's `ring.admins` and
 * `smartHome.access.camera.readers` for that.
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

// Run `yarn start` in packages/dev-backend alongside: it has a fake Ring with
// a linked account, and mock users. Open /ring, or
// http://localhost:7007/fixtures/ring/link to link the account as from Ring.
createDevApp({
  features: [
    plugin,
    catalogPlugin,
    mediaPlugin,
    smartHomePlugin,
    signalsPlugin,
    devSignals,
    devSignIn,
  ],
});
