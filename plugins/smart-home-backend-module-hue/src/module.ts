import { createBackendModule } from '@backstage/backend-plugin-api';
import { hueServiceRef } from '@beverts312/backstage-plugin-hue-node';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { createHueDeviceProvider } from './createHueDeviceProvider';

/**
 * Adds what is on the bridges in `hue.bridges`.
 *
 * @public
 */
export const smartHomeModuleHue = createBackendModule({
  pluginId: 'smart-home',
  moduleId: 'hue',
  register(reg) {
    reg.registerInit({
      deps: { hue: hueServiceRef, smartHome: smartHomeExtensionPoint },
      async init({ hue, smartHome }) {
        // Without a bridge, a page would only say that it isn't set up.
        if (hue.listBridges().length) {
          smartHome.addProvider(createHueDeviceProvider(hue));
        }
      },
    });
  },
});
