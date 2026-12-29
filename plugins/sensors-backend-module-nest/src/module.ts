import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { nestServiceRef } from '@beverts312/backstage-plugin-nest-node';
import { sensorsExtensionPoint } from '@beverts312/backstage-plugin-sensors-node';
import { createNestSensorProvider } from './createNestSensorProvider';

/**
 * Adds what the thermostats of the account in `nest` measure.
 *
 * @public
 */
export const sensorsModuleNest = createBackendModule({
  pluginId: 'sensors',
  moduleId: 'nest',
  register(reg) {
    reg.registerInit({
      deps: {
        logger: coreServices.logger,
        nest: nestServiceRef,
        sensors: sensorsExtensionPoint,
      },
      async init({ logger, nest, sensors }) {
        if (nest.isConfigured()) {
          sensors.addProvider(createNestSensorProvider({ logger, nest }));
        }
      },
    });
  },
});
