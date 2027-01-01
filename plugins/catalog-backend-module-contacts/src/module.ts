import { createBackendModule } from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { CompanyProcessor } from './CompanyProcessor';
import { PeopleProcessor } from './PeopleProcessor';

/**
 * Adds people and companies to the catalog.
 *
 * @public
 */
export const catalogModulePeople = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'people',
  register(reg) {
    reg.registerInit({
      deps: { catalog: catalogProcessingExtensionPoint },
      async init({ catalog }) {
        catalog.addProcessor(new PeopleProcessor());
        catalog.addProcessor(new CompanyProcessor());
      },
    });
  },
});
