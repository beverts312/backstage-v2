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
import { CatalogRefresher } from './CatalogRefresher';
import { readContactsRepo } from './config';
import { ContactsEditor } from './ContactsEditor';
import { createRouter } from './router';

/**
 * Backend plugin to add, change and delete contacts, with commits to the repo in
 * `contacts.catalogRepo`.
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
      },
      async init(deps) {
        const { config, httpRouter, logger, permissionsRegistry } = deps;
        const editor = new ContactsEditor({
          integrations: ScmIntegrations.fromConfig(config),
          logger,
          repo: readContactsRepo(config),
        });
        permissionsRegistry.addPermissions(contactsPermissions);
        httpRouter.use(
          await createRouter({
            ...deps,
            editor,
            refresher: new CatalogRefresher(deps),
          }),
        );
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
