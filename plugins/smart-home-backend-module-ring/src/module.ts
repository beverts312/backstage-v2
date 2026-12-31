import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { ringServiceRef } from '@beverts312/backstage-plugin-ring-node';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { createRingDeviceProvider } from './createRingDeviceProvider';

/**
 * Adds the doorbells and cameras of the account in `ring`.
 *
 * @public
 */
export const smartHomeModuleRing = createBackendModule({
  pluginId: 'smart-home',
  moduleId: 'ring',
  register(reg) {
    reg.registerInit({
      deps: {
        logger: coreServices.logger,
        ring: ringServiceRef,
        smartHome: smartHomeExtensionPoint,
      },
      async init({ logger, ring, smartHome }) {
        // Without an app, a page would only say that it isn't set up.
        if (ring.isConfigured()) {
          smartHome.addProvider(createRingDeviceProvider({ logger, ring }));
        }
      },
    });
  },
});
