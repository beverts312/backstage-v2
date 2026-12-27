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
import goveePlugin from '@beverts312/backstage-plugin-govee';
import huePlugin from '@beverts312/backstage-plugin-hue';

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
 * default mock user, which gets the same light signals: they go to everyone.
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

// Run `yarn start` in packages/dev-backend alongside: it has a fake Hue bridge
// and Govee account, entities for their lights, and mock users. Open /lights.
createDevApp({
  features: [
    plugin,
    catalogPlugin,
    goveePlugin,
    huePlugin,
    signalsPlugin,
    devSignals,
    devSignIn,
  ],
});
