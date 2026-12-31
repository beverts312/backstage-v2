import { createBackendModule } from '@backstage/backend-plugin-api';
import { goveeServiceRef } from '@beverts312/backstage-plugin-govee-node';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { createGoveeDeviceProvider } from './createGoveeDeviceProvider';

/**
 * Adds the lights of the account in `govee`.
 *
 * @public
 */
export const smartHomeModuleGovee = createBackendModule({
  pluginId: 'smart-home',
  moduleId: 'govee',
  register(reg) {
    reg.registerInit({
      deps: { govee: goveeServiceRef, smartHome: smartHomeExtensionPoint },
      async init({ govee, smartHome }) {
        // Without an account, a page would only say that it isn't set up.
        if (govee.isConfigured()) {
          smartHome.addProvider(createGoveeDeviceProvider(govee));
        }
      },
    });
  },
});
