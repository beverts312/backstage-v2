import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { ringServiceRef } from '@beverts312/backstage-plugin-ring-node';
import { sensorsExtensionPoint } from '@beverts312/backstage-plugin-sensors-node';
import { createRingSensorProvider } from './createRingSensorProvider';

/**
 * Adds motion at the doorbells and cameras of the account in `ring`.
 *
 * @public
 */
export const sensorsModuleRing = createBackendModule({
  pluginId: 'sensors',
  moduleId: 'ring',
  register(reg) {
    reg.registerInit({
      deps: {
        logger: coreServices.logger,
        ring: ringServiceRef,
        sensors: sensorsExtensionPoint,
      },
      async init({ logger, ring, sensors }) {
        if (ring.isConfigured()) {
          sensors.addProvider(createRingSensorProvider({ logger, ring }));
        }
      },
    });
  },
});
