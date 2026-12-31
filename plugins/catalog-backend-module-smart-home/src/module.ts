import { createBackendModule } from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { DeviceProcessor } from './DeviceProcessor';

/**
 * Adds the processor for devices to the catalog.
 *
 * @public
 */
export const catalogModuleSmartHome = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'smart-home',
  register(reg) {
    reg.registerInit({
      deps: { catalog: catalogProcessingExtensionPoint },
      async init({ catalog }) {
        catalog.addProcessor(new DeviceProcessor());
      },
    });
  },
});
