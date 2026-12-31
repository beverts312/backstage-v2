import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { nestServiceRef } from '@beverts312/backstage-plugin-nest-node';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { createNestDeviceProvider } from './createNestDeviceProvider';

/**
 * Adds the thermostats of the account in `nest`.
 *
 * @public
 */
export const smartHomeModuleNest = createBackendModule({
  pluginId: 'smart-home',
  moduleId: 'nest',
  register(reg) {
    reg.registerInit({
      deps: {
        logger: coreServices.logger,
        nest: nestServiceRef,
        smartHome: smartHomeExtensionPoint,
      },
      async init({ logger, nest, smartHome }) {
        // Without an account, a page would only say that it isn't set up.
        if (nest.isConfigured()) {
          smartHome.addProvider(createNestDeviceProvider({ logger, nest }));
        }
      },
    });
  },
});
