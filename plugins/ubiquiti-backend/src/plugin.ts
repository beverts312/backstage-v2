import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  UBIQUITI_PLUGIN_ID,
  ubiquitiPermissions,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  readUbiquitiCatalogRepo,
  ubiquitiServiceRef,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import { CatalogRefresher } from './CatalogRefresher';
import { CatalogRepoEditor } from './CatalogRepoEditor';
import { CatalogRepoReader } from './CatalogRepoReader';
import { ClientMatcher } from './ClientMatcher';
import { ClientImporter } from './ClientImporter';
import { EntityAssociator } from './EntityAssociator';
import { createRouter } from './router';

/**
 * Backend plugin to see the live status of the sites on the consoles in
 * `ubiquiti.consoles`, and the clients that are connected to them. Clients
 * can be imported, by pull request or directly, and entities associated with a
 * site, by pull request, in the repo in `ubiquiti.catalogRepo`.
 *
 * @public
 */
export const ubiquitiPlugin = createBackendPlugin({
  pluginId: UBIQUITI_PLUGIN_ID,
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
        ubiquiti: ubiquitiServiceRef,
      },
      async init({
        auth,
        catalog,
        config,
        httpRouter,
        permissionsRegistry,
        ...options
      }) {
        const { logger } = options;
        const integrations = ScmIntegrations.fromConfig(config);
        const repo = readUbiquitiCatalogRepo(config);
        const catalogRepo = new CatalogRepoReader({
          integrations,
          logger,
          repo,
        });
        const editor = new CatalogRepoEditor({
          catalogRepo,
          integrations,
          logger,
          repo,
        });
        const importer = new ClientImporter({
          auth,
          catalog,
          editor,
          refresher: new CatalogRefresher({ auth, catalog, config, logger }),
        });
        const associator = new EntityAssociator({ auth, catalog, editor });
        const matcher = new ClientMatcher({ auth, catalog, catalogRepo });
        permissionsRegistry.addPermissions(ubiquitiPermissions);
        httpRouter.use(
          await createRouter({ ...options, associator, importer, matcher }),
        );
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
