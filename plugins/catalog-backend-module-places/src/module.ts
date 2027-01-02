import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { PlacesProcessor } from './PlacesProcessor';

/**
 * Adds the places processor to the catalog.
 *
 * @public
 */
export const catalogModulePlaces = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'places',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        logger: coreServices.logger,
      },
      async init({ catalog, logger }) {
        catalog.addProcessor(new PlacesProcessor(logger));
      },
    });
  },
});
