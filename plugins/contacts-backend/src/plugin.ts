import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  CONTACTS_PLUGIN_ID,
  contactsPermissions,
} from '@beverts312/backstage-plugin-contacts-common';
import {
  readTemporalConfig,
  temporalClientServiceRef,
} from '@beverts312/backstage-plugin-temporal-node';
import { CatalogRefresher } from './CatalogRefresher';
import { readContactsRepo, readSearchConfig } from './config';
import { ContactsEditor } from './ContactsEditor';
import { ProfileSearches } from './ProfileSearches';
import { createRouter } from './router';

/**
 * Backend plugin to add, change and delete contacts, with commits to the repo in
 * `contacts.catalogRepo`, and to search for their social profiles.
 *
 * @public
 */
export const contactsPlugin = createBackendPlugin({
  pluginId: CONTACTS_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        temporal: temporalClientServiceRef,
      },
      async init(deps) {
        const { config, httpRouter, logger, permissionsRegistry } = deps;
        const editor = new ContactsEditor({
          integrations: ScmIntegrations.fromConfig(config),
          logger,
          repo: readContactsRepo(config),
        });
        const hasTemporal = readTemporalConfig(config).connections.length > 0;
        const searches = new ProfileSearches({
          config: readSearchConfig(config),
          logger,
          temporal: hasTemporal ? deps.temporal : undefined,
        });
        permissionsRegistry.addPermissions(contactsPermissions);
        httpRouter.use(
          await createRouter({
            ...deps,
            editor,
            searches,
            refresher: new CatalogRefresher(deps),
          }),
        );
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
