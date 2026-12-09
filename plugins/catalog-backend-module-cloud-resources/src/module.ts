import { createBackendModule } from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { CloudResourcesProcessor } from './processor/CloudResourcesProcessor';

/**
 * Adds the cloud resources processor to the catalog.
 *
 * @public
 */
export const catalogModuleCloudResources = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'cloud-resources',
  register(reg) {
    reg.registerInit({
      deps: { catalog: catalogProcessingExtensionPoint },
      async init({ catalog }) {
        catalog.addProcessor(new CloudResourcesProcessor());
      },
    });
  },
});
