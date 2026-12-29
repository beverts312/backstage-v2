import { createBackendModule } from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { MediaProcessor } from './MediaProcessor';

/**
 * Adds the media processor to the catalog.
 *
 * @public
 */
export const catalogModuleMedia = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'media',
  register(reg) {
    reg.registerInit({
      deps: { catalog: catalogProcessingExtensionPoint },
      async init({ catalog }) {
        catalog.addProcessor(new MediaProcessor());
      },
    });
  },
});
