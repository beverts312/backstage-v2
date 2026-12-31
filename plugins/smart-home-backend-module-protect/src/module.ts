import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { protectServiceRef } from '@beverts312/backstage-plugin-protect-node';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { createProtectDeviceProvider } from './createProtectDeviceProvider';

/**
 * Adds the devices on the consoles in `protect.consoles`.
 *
 * @public
 */
export const smartHomeModuleProtect = createBackendModule({
  pluginId: 'smart-home',
  moduleId: 'protect',
  register(reg) {
    reg.registerInit({
      deps: {
        logger: coreServices.logger,
        protect: protectServiceRef,
        smartHome: smartHomeExtensionPoint,
      },
      async init({ logger, protect, smartHome }) {
        // Without a console, a page would only say that it isn't set up.
        if (protect.listConsoles().length) {
          smartHome.addProvider(
            createProtectDeviceProvider({ logger, protect }),
          );
        }
      },
    });
  },
});
