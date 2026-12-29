import { createBackendModule } from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { ContactsProcessor } from './ContactsProcessor';

/**
 * Adds the contacts processor to the catalog.
 *
 * @public
 */
export const catalogModuleContacts = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'contacts',
  register(reg) {
    reg.registerInit({
      deps: { catalog: catalogProcessingExtensionPoint },
      async init({ catalog }) {
        catalog.addProcessor(new ContactsProcessor());
      },
    });
  },
});
